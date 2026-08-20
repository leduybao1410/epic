import "server-only";
import type { Bean, BeanTag } from "@/lib/data";
import { formatVnd, parseVndPrice } from "@/lib/currency";

/**
 * Live product catalog — fetched from WooCommerce on every request
 * (`cache: "no-store"`), not copied into the codebase. Price, stock, name
 * and weight always reflect whatever is currently in WooCommerce; there is
 * no build step or manual re-sync involved.
 *
 * WooCommerce doesn't model a short "origin" display tag or a shop-section
 * grouping (EVERYDAY/SIGNATURE/SINGLE ORIGIN/BLEND) as structured fields —
 * its own fields are name/price/stock/weight/long-form description. Those
 * two purely-cosmetic bits are curated here, keyed by the WooCommerce
 * product slug, and everything else comes straight from the API. If a
 * product's *classification* changes (e.g. it becomes a blend), update
 * CATALOG_COPY; if its *price or stock* changes, do nothing — it's already
 * live.
 */

const WC_URL = process.env.WC_URL;
const WC_CONSUMER_KEY = process.env.WC_CONSUMER_KEY;
const WC_CONSUMER_SECRET = process.env.WC_CONSUMER_SECRET;
// The "Cà Phê" category created when the catalog was first synced from
// WooCommerce. Override via env if the category is ever recreated (its
// numeric ID would change; the slug "ca-phe" would not).
const PRODUCT_CATEGORY_ID = process.env.WC_PRODUCT_CATEGORY_ID ?? "16";

export class ProductsUnavailableError extends Error {}

type CatalogCopy = { origin: string; tag: BeanTag };

const CATALOG_COPY: Record<string, CatalogCopy> = {
  "robusta-natural": { origin: "BẢO LỘC · ROBUSTA", tag: "EVERYDAY" },
  arabica: { origin: "LÂM ĐỒNG · WASHED", tag: "SINGLE ORIGIN" },
  "robusta-honey": { origin: "BẢO LỘC · HONEY", tag: "SIGNATURE" },
  "peru-cajamarca-jaen": { origin: "CAJAMARCA, PERU · WASHED", tag: "SINGLE ORIGIN" },
  "brazil-guima-cafe-rodomunho-32248": {
    origin: "CERRADO MINEIRO, BRAZIL · NATURAL",
    tag: "SINGLE ORIGIN",
  },
  ethiopia: { origin: "YIRGACHEFFE · WASHED", tag: "SINGLE ORIGIN" },
  "daily-muse-blend": { origin: "BLEND · ARABICA + ROBUSTA", tag: "BLEND" },
  "sweet-love-blend": { origin: "BLEND · PERU + ROBUSTA HONEY", tag: "BLEND" },
  "cozy-blend": { origin: "BLEND · BRAZIL + ROBUSTA HONEY", tag: "BLEND" },
  "gentle-brew-blend-4": { origin: "BLEND · BRAZIL + PERU", tag: "BLEND" },
};

// English fallback tasting notes (used if a slug has no matching key in
// src/locales/{en,vi}.json under products.<slug>.notes — see useI18n's t()
// fallback pattern used throughout the rest of the site).
const FALLBACK_NOTES: Record<string, string> = {
  "robusta-natural": "Everyday robusta — bold, low acidity",
  arabica: "Baked, caramel, citrus, nutty",
  "robusta-honey": "Caramel, honey, nutty, chocolate",
  "peru-cajamarca-jaen": "Red apple, hazelnut, chocolate",
  "brazil-guima-cafe-rodomunho-32248": "Dark cherry, vanilla, toffee",
  ethiopia: "Apricot, lime, delicate tea notes",
  "daily-muse-blend": "Peanut butter, raisin, chocolate",
  "sweet-love-blend": "Chocolate, red apple, hazelnut",
  "cozy-blend": "Chocolate, cherry, vanilla",
  "gentle-brew-blend-4": "Chocolate, red apple, hazelnut",
};

const DEFAULT_COPY: CatalogCopy = { origin: "EPIC COFFEE ROASTER", tag: "SIGNATURE" };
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

type WcProduct = {
  id: number;
  slug: string;
  name: string;
  price: string;
  regular_price: string;
  weight: string;
  stock_status: string;
  images: { src: string }[];
};

function requireConfig() {
  if (!WC_URL || !WC_CONSUMER_KEY || !WC_CONSUMER_SECRET) {
    throw new ProductsUnavailableError(
      "WC_URL, WC_CONSUMER_KEY and WC_CONSUMER_SECRET must be set (see .env.example).",
    );
  }
  return { url: WC_URL.replace(/\/$/, ""), key: WC_CONSUMER_KEY, secret: WC_CONSUMER_SECRET };
}

function toBean(p: WcProduct): Bean {
  const copy = CATALOG_COPY[p.slug] ?? DEFAULT_COPY;
  const priceNumber = parseVndPrice(p.price || p.regular_price || "0");
  const weightKg = Number.parseFloat(p.weight);

  return {
    id: p.id,
    slug: p.slug,
    name: decodeHtmlEntities(p.name),
    origin: copy.origin,
    tag: copy.tag,
    notes: FALLBACK_NOTES[p.slug] ?? "",
    price: formatVnd(priceNumber),
    weightGrams: Math.round((Number.isFinite(weightKg) ? weightKg : DEFAULT_WEIGHT_KG) * 1000),
    inStock: p.stock_status === "instock",
    image: p.images?.[0]?.src ?? null,
  };
}

/**
 * Live product list, fetched fresh on every call — this is what powers the
 * shop page, cart pricing, and checkout. Deliberately `cache: "no-store"`
 * so a price or stock change in WooCommerce shows up immediately; if this
 * ever needs to scale down WooCommerce API traffic, swap for
 * `next: { revalidate: 60 }` (or similar) instead of no-store.
 */
export async function getProducts(): Promise<Bean[]> {
  const { url, key, secret } = requireConfig();
  const auth = Buffer.from(`${key}:${secret}`).toString("base64");

  const res = await fetch(
    `${url}/wp-json/wc/v3/products?category=${PRODUCT_CATEGORY_ID}&per_page=100&status=publish&orderby=menu_order&order=asc`,
    {
      headers: { Authorization: `Basic ${auth}` },
      cache: "no-store",
    },
  );

  if (!res.ok) {
    throw new ProductsUnavailableError(
      `WooCommerce products request failed (HTTP ${res.status})`,
    );
  }

  const raw = (await res.json()) as WcProduct[];
  return raw.map(toBean);
}

const FEATURED_SLUGS = ["robusta-honey", "ethiopia", "daily-muse-blend"];

/** Curated homepage picks, by slug, still with live price/stock. Falls back
 *  to the first 3 live products if none of the curated slugs are found
 *  (e.g. one was deleted in WooCommerce). */
export async function getFeaturedProducts(): Promise<Bean[]> {
  const all = await getProducts();
  const bySlug = new Map(all.map((b) => [b.slug, b] as const));
  const featured = FEATURED_SLUGS.map((slug) => bySlug.get(slug)).filter(
    (b): b is Bean => b !== undefined,
  );
  return featured.length > 0 ? featured : all.slice(0, 3);
}
