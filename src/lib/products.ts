import "server-only";
import { observedFetch } from "@/lib/wordpress-traffic";
import { fetchWithRetry } from "@/lib/httpRetry";
import type { Bean, BeanTag, BrewMethod, PackVariation, ProductCopyFields } from "@/lib/data";
import type { Locale } from "@/i18n/types";
import { BREW_METHOD_OPTIONS } from "@/lib/data";
import { PACK_ATTRIBUTE_NAME, parseWeightLabelToGrams } from "@/lib/data";
import { formatVnd, parseVndPrice } from "@/lib/currency";

/**
 * Live product catalog — fetched from WooCommerce on every request
 * (`cache: "no-store"`), not copied into the codebase. Price, stock, name,
 * weight, category, attributes and tags always reflect whatever is
 * currently in WooCommerce; there is no build step or manual re-sync
 * involved.
 *
 * WooCommerce doesn't have a single "origin display string" field, so
 * `deriveOrigin()` below builds one from the pa_region/pa_country/pa_process
 * product attributes (see WOOCOMMERCE_TAXONOMY_PLAN.md for how those were
 * set up in wp-admin). Similarly `deriveTag()` maps the "Cà Phê Nguyên
 * Chất"/"Cà Phê Blend" categories and the Everyday/Signature/Decaf tags
 * onto the site's own BeanTag enum. Nothing here is hand-curated per
 * product slug anymore — reclassifying a product (e.g. giving it a new
 * region, or moving it into "Cà Phê Blend") in wp-admin is enough; no code
 * change needed.
 */

const WC_URL = process.env.WC_URL;
const WC_CONSUMER_KEY = process.env.WC_CONSUMER_KEY;
const WC_CONSUMER_SECRET = process.env.WC_CONSUMER_SECRET;
// The "Cà Phê" category created when the catalog was first synced from
// WooCommerce. Override via env if the category is ever recreated (its
// numeric ID would change; the slug "ca-phe" would not).
const PRODUCT_CATEGORY_ID = process.env.WC_PRODUCT_CATEGORY_ID ?? "16";
// Subcategory slugs created for the Single Origin / Blend split (see
// WOOCOMMERCE_TAXONOMY_PLAN.md). Slugs, not ids, so they survive the
// category ever being deleted and recreated in wp-admin.
const BLEND_CATEGORY_SLUG = "ca-phe-blend";
// Global attribute slugs (Products → Attributes in wp-admin). WooCommerce
// always prefixes a global attribute's taxonomy slug with "pa_".
const ATTR_VARIETY = "pa_variety";
const ATTR_COUNTRY = "pa_country";
const ATTR_REGION = "pa_region";
const ATTR_ELEVATION = "pa_elevation";
const ATTR_PROCESS = "pa_process";
// Tag slugs that describe a marketing tier rather than a flavor note — kept
// out of the flavor-note list `deriveNotes()` builds, and used by
// `deriveTag()` to set EVERYDAY/SIGNATURE/DECAF.
const TIER_TAG_SLUGS = new Set(["everyday", "signature", "decaf"]);
// Tag slugs that mark a bean as recommended for a given home brew method —
// same idea as TIER_TAG_SLUGS: kept out of the flavor-note list, read by
// `deriveBrewMethods()` for the homepage's brew-method showcase. Sourced
// from BREW_METHOD_OPTIONS so the two lists can never drift apart.
const BREW_METHOD_TAG_SLUGS = new Set<string>(BREW_METHOD_OPTIONS.map((o) => o.value));

export class ProductsUnavailableError extends Error {}

const DEFAULT_WEIGHT_KG = 0.25;

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_match, code: string) => String.fromCharCode(Number(code)));
}

/**
 * WooCommerce's description/short_description fields are HTML (the shop
 * owner writes them in the WP editor). The product detail page just wants
 * plain paragraphs, so this turns block-level tags into paragraph breaks,
 * strips everything else, and decodes entities — good enough for the kind
 * of copy WooCommerce descriptions actually contain (a few short paragraphs,
 * maybe a list), without pulling in an HTML sanitizer for one field.
 */
function htmlToParagraphs(html: string | undefined): string[] {
  if (!html) return [];
  const withBreaks = html
    .replace(/<\/(p|div|li|h[1-6])>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "");
  return decodeHtmlEntities(withBreaks)
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

type WcTerm = { id: number; name: string; slug: string };
type WcAttribute = { id: number; name: string; slug: string; options: string[] };

type WcProduct = {
  id: number;
  slug: string;
  name: string;
  price: string;
  regular_price: string;
  weight: string;
  stock_status: string;
  images: { src: string }[];
  description?: string;
  short_description?: string;
  categories?: WcTerm[];
  tags?: WcTerm[];
  attributes?: WcAttribute[];
  /** "simple" | "variable" | ... — only "variable" products can have pack-size variations. */
  type?: string;
  /** WooCommerce product meta — the wholesale tier rates live here (see parseWholesaleTiers). */
  meta_data?: { key: string; value: unknown }[];
};

/** A single variation attribute value on a WcVariation — note `option` (singular string), unlike a parent product's `options` (string array). */
type WcVariationAttribute = { id: number; name: string; option: string };

type WcVariation = {
  id: number;
  price: string;
  regular_price: string;
  sale_price: string;
  weight: string;
  sku: string;
  stock_status: string;
  /** Present only when the store measures the variation's own stock. */
  manage_stock?: boolean;
  stock_quantity?: number | null;
  attributes: WcVariationAttribute[];
};

/** All option values for a given global attribute slug (e.g. "pa_variety") on this product. Empty array if the attribute isn't set. */
function attrOptions(attributes: WcAttribute[] | undefined, slug: string): string[] {
  return attributes?.find((a) => a.slug === slug)?.options ?? [];
}

// Only the ≥5kg tier is active. The 10kg / 100kg / 200kg / 500kg tiers were
// disabled — their WooCommerce meta fields (`_epic_wholesale_10kg` etc.) may
// still exist in wp-admin, but they're no longer read, listed, or priced
// against here. Re-add an entry to switch a larger tier back on.
const WHOLESALE_TIER_META = [{ key: "_epic_wholesale_5kg", minKg: 5 }] as const;

/**
 * Reads the 1kg wholesale tier prices from WooCommerce product meta
 * (`_epic_wholesale_5kg`, a per-kg VND rate the shop owner edits in
 * wp-admin). Returns tiers sorted ascending by `minKg`, dropping any that
 * don't parse to a positive integer. Empty array when no tiers are
 * configured — the 1kg variation then keeps its own base price.
 */
function parseWholesaleTiers(meta: WcProduct["meta_data"]): { minKg: number; pricePerKg: number }[] {
  return WHOLESALE_TIER_META.flatMap(({ key, minKg }) => {
    const match = meta?.find((m) => m.key === key);
    const pricePerKg = match && (typeof match.value === "string" || typeof match.value === "number")
      ? Number.parseInt(String(match.value), 10)
      : NaN;
    return Number.isInteger(pricePerKg) && pricePerKg > 0 ? [{ minKg, pricePerKg }] : [];
  });
}

/**
 * Resolves one WooCommerce variation to a PackVariation — or null if it
 * doesn't carry a `PACK_ATTRIBUTE_NAME` attribute value at all (e.g. a
 * variable product set up for some other reason entirely). Weight is
 * derived from the size label itself first (see parseWeightLabelToGrams)
 * rather than trusted purely from the variation's own `weight` field —
 * a wp-admin editor is far more likely to remember to price a variation
 * than to also fill in its shipping weight separately.
 */
function toPackVariation(v: WcVariation): PackVariation | null {
  const weightLabel = v.attributes.find(
    (a) => a.name.trim().toLowerCase() === PACK_ATTRIBUTE_NAME.toLowerCase(),
  )?.option;
  if (!weightLabel) return null;

  const priceNumber = parseVndPrice(v.price || v.regular_price || "0");
  // WooCommerce's `price` already IS the sale price while a sale runs, so the
  // only way to show the struck-through "was" price is to compare it with
  // `regular_price` here. Empty strings are common (no regular price set) and
  // parse to 0, which never beats the current price.
  const regularPriceNumber = parseVndPrice(v.regular_price || v.sale_price || "0");
  const isOnSale = regularPriceNumber > priceNumber && priceNumber > 0;
  const labelGrams = parseWeightLabelToGrams(weightLabel);
  const fieldKg = Number.parseFloat(v.weight);
  const fieldGrams = Number.isFinite(fieldKg) && fieldKg > 0 ? Math.round(fieldKg * 1000) : undefined;
  const weightGrams = labelGrams ?? fieldGrams ?? Math.round(DEFAULT_WEIGHT_KG * 1000);
  const actualWeightLabel = labelGrams != null ? weightLabel : fieldGrams != null
    ? fieldGrams % 1000 === 0 ? `${fieldGrams / 1000}kg` : `${fieldGrams}g`
    : weightLabel;

  return {
    variationId: v.id,
    weightLabel: actualWeightLabel,
    price: formatVnd(priceNumber),
    weightGrams,
    weightKnown: Boolean(labelGrams || fieldGrams),
    inStock: v.stock_status === "instock",
    sku: v.sku ?? "",
    regularPrice: isOnSale ? formatVnd(regularPriceNumber) : undefined,
    regularPriceVnd: isOnSale ? regularPriceNumber : undefined,
    stockLeft: v.manage_stock === true && typeof v.stock_quantity === "number" ? v.stock_quantity : null,
  };
}

/**
 * BLEND comes from the "Cà Phê Blend" category (see BLEND_CATEGORY_SLUG);
 * otherwise a same-named product tag (Decaf/Signature/Everyday, checked in
 * that priority order) sets the tier; a plain single-origin product with
 * none of those tags defaults to "SINGLE ORIGIN".
 */
function deriveTag(categories: WcTerm[] | undefined, tags: WcTerm[] | undefined): BeanTag {
  const categorySlugs = new Set((categories ?? []).map((c) => c.slug));
  const tagSlugs = new Set((tags ?? []).map((t) => t.slug));
  if (categorySlugs.has(BLEND_CATEGORY_SLUG)) return "BLEND";
  if (tagSlugs.has("decaf")) return "DECAF";
  if (tagSlugs.has("signature")) return "SIGNATURE";
  if (tagSlugs.has("everyday")) return "EVERYDAY";
  return "SINGLE ORIGIN";
}

/**
 * Short display string for the shop grid/detail page header, built from the
 * pa_region/pa_country/pa_process attribute values:
 *  - Single origin, Vietnam: "REGION · PROCESS" (e.g. "BẢO LỘC · NATURAL").
 *  - Single origin, other countries: "REGION, COUNTRY · PROCESS" (falls
 *    back to just COUNTRY if no region attribute is set).
 *  - Blend: "BLEND · " + whichever attribute actually varies across the
 *    blend's components — countries if it's a multi-country blend,
 *    otherwise varieties (e.g. an Arabica+Robusta blend from one country).
 *  - No attributes set at all yet (brand-new product): "EPIC COFFEE ROASTER".
 */
function deriveOrigin(
  tag: BeanTag,
  variety: string[],
  country: string[],
  region: string[],
  processMethod: string[],
): string {
  if (tag === "BLEND") {
    const uniqCountries = Array.from(new Set(country));
    const parts = uniqCountries.length > 1 ? uniqCountries : Array.from(new Set(variety));
    return parts.length > 0 ? `BLEND · ${parts.map((p) => p.toUpperCase()).join(" + ")}` : "BLEND";
  }

  const place = region[0] ?? country[0];
  if (!place) return "EPIC COFFEE ROASTER";

  const placeLabel = region[0] && country[0] && country[0] !== "Vietnam"
    ? `${region[0]}, ${country[0]}`
    : place;
  const proc = processMethod[0];
  return proc ? `${placeLabel.toUpperCase()} · ${proc.toUpperCase()}` : placeLabel.toUpperCase();
}

/** Flavor-note tags only (tier tags like Everyday/Signature/Decaf, and brew-method tags like Pour Over/Phin/Cold Brew, excluded), comma-joined in whatever order WooCommerce returns them. Empty string if the product has no flavor tags yet. */
function deriveNotes(tags: WcTerm[] | undefined): string {
  return (tags ?? [])
    .filter((t) => !TIER_TAG_SLUGS.has(t.slug) && !BREW_METHOD_TAG_SLUGS.has(t.slug))
    .map((t) => t.name)
    .join(", ");
}

/** Brew-method tags on this product (Pour Over / Phin / Cold Brew), matched by slug against BREW_METHOD_TAG_SLUGS. Empty array if the shop owner hasn't assigned one yet. */
function deriveBrewMethods(tags: WcTerm[] | undefined): BrewMethod[] {
  return (tags ?? [])
    .map((t) => t.slug)
    .filter((slug): slug is BrewMethod => BREW_METHOD_TAG_SLUGS.has(slug));
}

function requireConfig() {
  if (!WC_URL || !WC_CONSUMER_KEY || !WC_CONSUMER_SECRET) {
    throw new ProductsUnavailableError(
      "WC_URL, WC_CONSUMER_KEY and WC_CONSUMER_SECRET must be set (see .env.example).",
    );
  }
  return { url: WC_URL.replace(/\/$/, ""), key: WC_CONSUMER_KEY, secret: WC_CONSUMER_SECRET };
}

const PRODUCT_COPY_META_PREFIX = "_epic_product_copy_";
const PRODUCT_COPY_LOCALES: Locale[] = ["vi", "en", "ru", "hi", "zh", "ko", "ja"];

function productTranslations(meta: WcProduct["meta_data"]): Bean["productTranslations"] {
  const result: NonNullable<Bean["productTranslations"]> = {};
  for (const locale of PRODUCT_COPY_LOCALES) {
    const entry = meta?.find((item) => item.key === `${PRODUCT_COPY_META_PREFIX}${locale}`);
    if (!entry || !entry.value || typeof entry.value !== "object" || Array.isArray(entry.value)) continue;
    const copy: ProductCopyFields = {};
    for (const field of ["name", "notes", "excerpt", "description"] as const) {
      const value = (entry.value as Record<string, unknown>)[field];
      if (typeof value === "string") copy[field] = value;
    }
    if (Object.keys(copy).length > 0) result[locale] = copy;
  }
  return result;
}

function toBean(p: WcProduct, variations: WcVariation[] = []): Bean {
  const priceNumber = parseVndPrice(p.price || p.regular_price || "0");
  const weightKg = Number.parseFloat(p.weight);

  const variety = attrOptions(p.attributes, ATTR_VARIETY);
  const country = attrOptions(p.attributes, ATTR_COUNTRY);
  const region = attrOptions(p.attributes, ATTR_REGION);
  const elevation = attrOptions(p.attributes, ATTR_ELEVATION);
  const processMethod = attrOptions(p.attributes, ATTR_PROCESS);

  const tag = deriveTag(p.categories, p.tags);
  const origin = deriveOrigin(tag, variety, country, region, processMethod);
  const notes = deriveNotes(p.tags);
  const brewMethods = deriveBrewMethods(p.tags);

  return {
    id: p.id,
    productType: p.type === "simple" || p.type === "variable" ? p.type : undefined,
    slug: p.slug,
    name: decodeHtmlEntities(p.name),
    productTranslations: productTranslations(p.meta_data),
    origin,
    tag,
    notes,
    variety,
    country,
    region,
    elevation,
    process: processMethod,
    brewMethods,
    price: formatVnd(priceNumber),
    weightGrams: Math.round((Number.isFinite(weightKg) ? weightKg : DEFAULT_WEIGHT_KG) * 1000),
    weightKnown: Number.isFinite(weightKg) && weightKg > 0,
    inStock: p.stock_status === "instock",
    wholesaleTiers: parseWholesaleTiers(p.meta_data),
    image: p.images?.[0]?.src ?? null,
    images: (p.images ?? []).map((img) => img.src).filter(Boolean),
    description: htmlToParagraphs(p.description || p.short_description),
    excerpt: htmlToParagraphs(p.short_description || p.description).slice(0, 2),
    variations: variations.map(toPackVariation).filter((v): v is PackVariation => v !== null),
  };
}

async function readProductApi<T>(
  endpoint: "products" | "product" | "variations",
  url: string,
  init: RequestInit,
  parse: (response: Response) => Promise<T>,
): Promise<T> {
  const started = Date.now();
  let attempts = 0;
  try {
    const response = await fetchWithRetry(
      url,
      { ...init, signal: AbortSignal.timeout(4000) },
      { retries: 1, backoffMs: 300, onAttempt: (attempt) => { attempts = attempt; } },
    );
    return await parse(response);
  } catch (error) {
    const cause = error instanceof Error ? error.cause as { code?: string } | undefined : undefined;
    console.warn("WooCommerce product read failed", {
      endpoint,
      attempts,
      code: cause?.code ?? (error instanceof Error ? error.name : "unknown"),
      elapsedMs: Date.now() - started,
    });
    if (error instanceof ProductsUnavailableError) throw error;
    throw new ProductsUnavailableError("Could not read WooCommerce product data.", { cause: error });
  }
}

async function readProductList<T>(response: Response): Promise<T[]> {
  if (!response.ok) {
    throw new ProductsUnavailableError(`WooCommerce product read failed (HTTP ${response.status}).`);
  }
  const payload: unknown = await response.json();
  if (!Array.isArray(payload)) {
    throw new ProductsUnavailableError("WooCommerce returned an invalid product list.");
  }
  return payload as T[];
}

/**
 * A variable product's variations. Compatibility mode returns an empty
 * array for a simple product or fetch failure so existing cart/detail pages
 * retain their fallback behavior; the support catalog opts into strict mode
 * so a failed read cannot become a fabricated pack price. Not filtered by `type`
 * up front — asking WooCommerce directly is simpler than trusting a
 * `type` field to always be present, and a simple product's variations
 * endpoint just returns an empty list anyway.
 */
const variationReads = new Map<string, Promise<WcVariation[]>>();
let activeVariationReads = 0;
const variationQueue: Array<() => void> = [];

async function withVariationLimit<T>(work: () => Promise<T>): Promise<T> {
  if (activeVariationReads >= 4 || variationQueue.length > 0) await new Promise<void>((resolve) => variationQueue.push(resolve));
  activeVariationReads++;
  try { return await work(); }
  finally {
    activeVariationReads--;
    variationQueue.shift()?.();
  }
}

async function fetchWcVariations(productId: number, options?: { strict?: boolean; revalidateSeconds?: number }): Promise<WcVariation[]> {
  const key = `${productId}:${options?.revalidateSeconds ?? "live"}:${options?.strict ?? false}`;
  const cached = variationReads.get(key);
  if (cached) return cached;
  const pending = withVariationLimit(async () => {
    try {
      const { url, key, secret } = requireConfig();
      const auth = Buffer.from(`${key}:${secret}`).toString("base64");
      return await readProductApi(
        "variations",
        `${url}/wp-json/wc/v3/products/${productId}/variations?per_page=100`,
        {
          headers: { Authorization: `Basic ${auth}` },
          ...(options?.revalidateSeconds != null
            ? { next: { revalidate: options.revalidateSeconds } }
            : { cache: "no-store" as const }),
        },
        readProductList<WcVariation>,
      );
    } catch (error) {
      if (options?.strict) throw error;
      return [];
    }
  });
  variationReads.set(key, pending);
  try { return await pending; }
  finally { variationReads.delete(key); }
}

/**
 * Pack-size variations for a single product, for server-side price/weight
 * resolution (see resolveCartLines in src/lib/cart.ts) — kept separate from
 * getProductBySlug so the cart/checkout path can fetch by the numeric id
 * it already has (from the bulk catalog) without an extra slug round trip.
 */
export async function getProductVariations(productId: number, options?: { strict: boolean }): Promise<PackVariation[]> {
  const raw = await fetchWcVariations(productId, options);
  return raw.map(toPackVariation).filter((v): v is PackVariation => v !== null);
}

/** Support-only variation read: 60s Next data cache and failure propagation. */
export async function getSupportProductVariations(productId: number): Promise<PackVariation[]> {
  const raw = await fetchWcVariations(productId, { strict: true, revalidateSeconds: 60 });
  return raw.map(toPackVariation).filter((v): v is PackVariation => v !== null);
}

/**
 * `revalidateSeconds` opts a call into ISR caching instead of the default
 * live `no-store` fetch — only safe for read-mostly, not-price-critical
 * reads (homepage "best sellers"/"featured" picks). Every price/stock-
 * sensitive caller (shop page, cart, checkout, reorder) omits it and keeps
 * the original always-fresh behavior unchanged.
 */
async function fetchWcProducts(
  queryParams: string,
  options?: { revalidateSeconds?: number },
): Promise<WcProduct[]> {
  const { url, key, secret } = requireConfig();
  const auth = Buffer.from(`${key}:${secret}`).toString("base64");

  return readProductApi(
    "products",
    `${url}/wp-json/wc/v3/products?${queryParams}`,
    {
      headers: { Authorization: `Basic ${auth}` },
      ...(options?.revalidateSeconds != null
        ? { next: { revalidate: options.revalidateSeconds } }
        : { cache: "no-store" as const }),
    },
    readProductList<WcProduct>,
  );
}

/**
 * Single WooCommerce product by numeric ID (not slug) — used to resolve the
 * "Linked Coffee" meta box's specific-product field (see
 * epic-news-product-link's includes/class-meta-box.php,
 * `epic_linked_product_id`). Scoped to the shop category, same reasoning as
 * getProductBySlug(): a stale/unrelated WooCommerce product ID (or one
 * that's since been moved out of the shop category) never leaks onto the
 * site as a "related" pick. `null` covers both "no such product" and
 * "product exists but isn't in the shop category" — callers don't need to
 * tell those apart.
 */
async function fetchWcProductById(id: number): Promise<WcProduct | null> {
  const { url, key, secret } = requireConfig();
  const auth = Buffer.from(`${key}:${secret}`).toString("base64");

  const res = await observedFetch(`${url}/wp-json/wc/v3/products/${id}`, {
    headers: { Authorization: `Basic ${auth}` },
    cache: "no-store",
  });

  if (res.status === 404) return null;
  if (!res.ok) {
    throw new ProductsUnavailableError(`WooCommerce product request failed (HTTP ${res.status})`);
  }

  const product = (await res.json()) as WcProduct;
  const inShopCategory = (product.categories ?? []).some((c) => String(c.id) === PRODUCT_CATEGORY_ID);
  return inShopCategory ? product : null;
}

/**
 * Live product list, fetched fresh on every call — this is what powers the
 * shop page, cart pricing, and checkout. Deliberately `cache: "no-store"`
 * so a price or stock change in WooCommerce shows up immediately; if this
 * ever needs to scale down WooCommerce API traffic, swap for
 * `next: { revalidate: 60 }` (or similar) instead of no-store.
 */
export async function getProducts(options?: { revalidateSeconds?: number }): Promise<Bean[]> {
  const raw = await fetchWcProducts(
    `category=${PRODUCT_CATEGORY_ID}&per_page=100&status=publish&orderby=menu_order&order=asc`,
    options,
  );
  return raw.map((p) => toBean(p));
}

/**
 * Best-selling coffee bags, ranked by WooCommerce's own sales count
 * (`orderby=popularity` sorts by `total_sales`) — this reflects what
 * customers have actually bought, not a curated pick.
 */
export async function getBestSellers(limit = 5): Promise<Bean[]> {
  // Homepage-only read — 60s ISR instead of live no-store, since a
  // best-sellers ranking doesn't need to the second.
  const raw = await fetchWcProducts(
    `category=${PRODUCT_CATEGORY_ID}&per_page=${limit}&status=publish&orderby=popularity&order=desc`,
    { revalidateSeconds: 60 },
  );
  return raw.map((p) => toBean(p));
}

const FEATURED_SLUGS = [
  "robusta-honey",
  "ethiopia",
  "daily-muse-blend",
  "robusta-natural",
  "peru-cajamarca-jaen",
];

/** Curated homepage picks, by slug, still with live price/stock. Falls back
 *  to the first 5 live products if none of the curated slugs are found
 *  (e.g. one was deleted in WooCommerce). */
export async function getFeaturedProducts(): Promise<Bean[]> {
  // Homepage-only read — 60s ISR instead of live no-store (see getBestSellers).
  const all = await getProducts({ revalidateSeconds: 60 });
  const bySlug = new Map(all.map((b) => [b.slug, b] as const));
  const featured = FEATURED_SLUGS.map((slug) => bySlug.get(slug)).filter(
    (b): b is Bean => b !== undefined,
  );
  return featured.length > 0 ? featured : all.slice(0, 5);
}

/**
 * Single product for the product detail page, looked up by slug directly
 * against WooCommerce's own `?slug=` filter (not by fetching the whole
 * catalog and scanning) — cheaper, and it's the same live no-store fetch as
 * everything else here. Scoped to the shop category so a slug from outside
 * it (or a stale/deleted product) correctly resolves to "not found" rather
 * than leaking an unrelated WooCommerce product onto the site.
 */
export async function getProductBySlug(
  slug: string,
  options?: { revalidateSeconds?: number; strict?: boolean },
): Promise<Bean | null> {
  const raw = await fetchWcProducts(
    `slug=${encodeURIComponent(slug)}&category=${PRODUCT_CATEGORY_ID}&status=publish`,
    options,
  );
  if (!raw[0]) return null;
  // Variations are only fetched here (not in the bulk list functions below)
  // — this is the one place a size picker with real per-size pricing is
  // actually shown, so it's the only place worth the extra API round trip.
  const variations = raw[0].type === "variable"
    ? await fetchWcVariations(raw[0].id, options)
    : [];
  return toBean(raw[0], variations);
}

/**
 * The product behind the homepage flash-sale banner. The homepage is
 * pre-rendered/incrementally revalidated, so a single transient WooCommerce
 * failure during that render would cache a banner-less page for every visitor
 * until the next revalidation — this retries once before giving up. Returns
 * null only when the catalogue really is unreachable.
 */
export async function getFlashSaleProduct(slug: string): Promise<Bean | null> {
  const options = { revalidateSeconds: 60 };
  try {
    return await getProductBySlug(slug, options);
  } catch {
    try {
      return await getProductBySlug(slug, options);
    } catch {
      return null;
    }
  }
}

/**
 * Other beans to show on the product detail page — same tag/category as the
 * current one, current product excluded, capped to `limit`. Falls back to
 * any other in-stock products if the tag has nothing else, so the section
 * never renders empty next to a lone single-origin or blend.
 */
export async function getRelatedProducts(bean: Bean, limit = 4, options?: { revalidateSeconds?: number }): Promise<Bean[]> {
  const all = await getProducts(options);
  const others = all.filter((b) => b.slug !== bean.slug);
  const sameTag = others.filter((b) => b.tag === bean.tag);
  const picks = sameTag.length > 0 ? sameTag : others;
  return picks.slice(0, limit);
}

/** The "Linked Coffee" an editor set on a news post — see
 *  NewsPost["linkedProduct"] in src/lib/news-shared.ts, sourced from the
 *  epic-news-product-link WordPress plugin's meta box. All three parts are
 *  optional. */
type ProductLink = {
  productId?: number;
  categoryId?: number;
  tagSlugs?: string[];
};

/**
 * Beans for a news article's related-coffee sidebar, driven entirely by the
 * editor's explicit "Linked Coffee" choice on that post (see ProductLink
 * above) rather than guessed from post content. Priority order:
 *  1. The specific linked product, if set — shown first.
 *  2. Other products in the linked category and/or carrying any of the
 *     linked tags, filling in up to `limit`.
 *  3. If a specific product was linked but categories/tags left the list
 *     short, padded out with getRelatedProducts() (same BeanTag) so a
 *     single linked product never renders alone.
 *  4. If nothing was linked at all, or the linked category/tags matched no
 *     products, the site's curated featured picks — the section is never
 *     empty just because a post has no editorial link set yet.
 */
export async function getRelatedProductsForPost(link: ProductLink, limit = 4): Promise<Bean[]> {
  const { productId, categoryId, tagSlugs = [] } = link;
  const needsCatalog = Boolean(categoryId) || tagSlugs.length > 0;

  const [linkedProduct, catalog] = await Promise.all([
    productId ? fetchWcProductById(productId) : Promise.resolve(null),
    needsCatalog
      ? fetchWcProducts(`category=${PRODUCT_CATEGORY_ID}&per_page=100&status=publish`, { revalidateSeconds: 60 })
      : Promise.resolve([] as WcProduct[]),
  ]);

  const seen = new Set<number>();
  const picks: Bean[] = [];

  if (linkedProduct) {
    seen.add(linkedProduct.id);
    picks.push(toBean(linkedProduct));
  }

  for (const p of catalog) {
    if (picks.length >= limit || seen.has(p.id)) continue;
    const inCategory = categoryId ? (p.categories ?? []).some((c) => c.id === categoryId) : false;
    const inTags = tagSlugs.length > 0 ? (p.tags ?? []).some((t) => tagSlugs.includes(t.slug)) : false;
    if (!inCategory && !inTags) continue;
    seen.add(p.id);
    picks.push(toBean(p));
  }

  if (picks.length > 0 && picks.length < limit && linkedProduct) {
    const more = await getRelatedProducts(toBean(linkedProduct), limit - picks.length, { revalidateSeconds: 60 });
    for (const b of more) {
      if (seen.has(b.id)) continue;
      seen.add(b.id);
      picks.push(b);
    }
  }

  return picks.length > 0 ? picks.slice(0, limit) : (await getFeaturedProducts()).slice(0, limit);
}
