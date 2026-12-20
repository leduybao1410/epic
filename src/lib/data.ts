import type { Locale } from "@/i18n/types";

export type BeanTag =
  | "EVERYDAY"
  | "SIGNATURE"
  | "SINGLE ORIGIN"
  | "BLEND"
  | "DECAF";

export type ProductCopyFields = {
  name?: string;
  notes?: string;
  excerpt?: string;
  description?: string;
};

export type Bean = {
  /**
   * WooCommerce's own numeric product ID. This is what the checkout order
   * line items link back to (`product_id` in WcLineItem) so an order in
   * wp-admin resolves to the real product record — stock decrements,
   * per-product sales reports, etc. `slug` is used everywhere else in the
   * cart/UI because it's stable and human-readable, but WooCommerce orders
   * need the numeric id.
   */
  id: number;
  /** WooCommerce product type; optional for persisted/legacy catalog records. */
  productType?: "simple" | "variable";
  slug: string;
  name: string;
  /** Per-locale product copy loaded from EPIC's WooCommerce product metadata. */
  productTranslations?: Partial<Record<Locale, ProductCopyFields>>;
  /**
   * Short display string built from the WooCommerce attributes below (e.g.
   * "BẢO LỘC · NATURAL", "BLEND · ARABICA + ROBUSTA") — see
   * `deriveOrigin()` in products.ts. Not a WooCommerce field itself.
   */
  origin: string;
  /**
   * Flavor-note tasting notes, comma-joined from this product's WooCommerce
   * tags (its tier tag — Everyday/Signature/Decaf — excluded). Falls back to
   * an empty string if the product has no flavor tags yet. The visible copy
   * on the shop grid/detail page prefers the matching WordPress
   * `_epic_product_copy_{locale}` translation. Locale JSON remains a migration
   * fallback; this field supplies the final WooCommerce fallback for a
   * product with no translated copy yet.
   */
  notes: string;
  price: string;
  /**
   * Derived from WooCommerce's own category/tag structure — see
   * `deriveTag()` in products.ts. "BLEND" comes from the "Cà Phê Blend"
   * category; EVERYDAY/SIGNATURE/DECAF come from a same-named product tag;
   * anything else in the "Cà Phê Nguyên Chất" category defaults to
   * "SINGLE ORIGIN".
   */
  tag: BeanTag;
  /** WooCommerce `pa_variety` attribute values (e.g. ["Arabica"], or ["Arabica", "Robusta"] for a blend). Empty if unset. */
  variety: string[];
  /** WooCommerce `pa_country` attribute values. Empty if unset. */
  country: string[];
  /** WooCommerce `pa_region` attribute values — skipped for most blends. Empty if unset. */
  region: string[];
  /** WooCommerce `pa_elevation` attribute values (growing elevation, e.g. "600–1000m"). Empty if unset. */
  elevation: string[];
  /** WooCommerce `pa_process` attribute values (e.g. "Washed", "Honey", "Natural") — usually empty for blends. Empty if unset. */
  process: string[];
  /**
   * Which home brew method(s) this bean is recommended for — sourced from
   * this product's WooCommerce tags (Pour Over / Phin / Cold Brew tags,
   * see BREW_METHOD_OPTIONS below), NOT a code-side guess. Empty until the
   * shop owner assigns one of those tags to the product in wp-admin; the
   * homepage's brew-method showcase falls back to showing every bean while
   * this is empty across the whole catalog, so a not-yet-tagged catalog
   * never renders an empty section.
   */
  brewMethods: BrewMethod[];
  /**
   * Shipping weight in grams, used for ViettelPost fee calculation and shipment
   * creation. Defaults to 250 (a standard retail bag) — replace with the
   * real per-product weight once known.
   */
  weightGrams: number;
  /** True only when WooCommerce supplied a positive explicit weight. */
  weightKnown?: boolean;
  inStock: boolean;
  /** Product photo URL from WooCommerce, or null if none is set there. Same as `images[0]`. */
  image: string | null;
  /**
   * Every product photo WooCommerce has for this product, in its own image
   * order — powers the product detail page's thumbnail gallery. Empty array
   * if none are set there.
   */
  images: string[];
  /**
   * Wholesale quantity tiers for the 1kg pack, each a per-kg VND price that
   * applies once a cart line's total weight (1kg-pack quantity) reaches
   * `minKg`. Sorted ascending by `minKg`. Sourced from WooCommerce product
   * meta `_epic_wholesale_5kg` (admin-editable, no deploy to change; the
   * larger 10kg/100kg/200kg/500kg tiers are disabled — see
   * WHOLESALE_TIER_META in products.ts). Empty array if no tiers are
   * configured — the
   * variation then keeps its own base price regardless of quantity. Applied
   * in `resolveCartLines()` in cart.ts, which swaps in the tier's
   * `pricePerKg` for the 1kg variation's unit price when the threshold is met.
   */
  wholesaleTiers: { minKg: number; pricePerKg: number }[];
  /**
   * Long-form product description, as paragraphs — WooCommerce's own
   * description (falling back to short_description) for this product, HTML
   * stripped down to plain paragraphs. Only used on the product detail page;
   * empty array if the shop owner hasn't written one for this product yet.
   */
  description: string[];
  /**
   * Short intro blurb, as paragraphs — WooCommerce's own short_description
   * (falling back to the start of description). Used for the one/two-line
   * summary directly under the price on the product detail page; the fuller
   * `description` above goes in the "About this coffee" section.
   */
  excerpt: string[];
  /**
   * Real WooCommerce variations for this product, one per pack size — only
   * populated when the product has been converted to a WooCommerce
   * "Variable product" with a `PACK_ATTRIBUTE_NAME` attribute (see below).
   * Each entry carries its OWN price and weight, set independently in
   * wp-admin — this is what lets 500g/1kg actually cost something other
   * than a flat multiple of the 250g price.
   *
   * Empty array for a plain "Simple product" (the common case today) — the
   * storefront then falls back to the old PACK_OPTIONS quantity-multiplier
   * behavior (same unit price × quantity) for that product. A product can
   * be converted at any time with zero code changes on this end; the site
   * picks up real variation pricing automatically the next time its page
   * is fetched.
   */
  variations: PackVariation[];
};

/**
 * One WooCommerce product variation, resolved to what the storefront/cart
 * actually needs. `weightLabel` is the variation's own value for the
 * `PACK_ATTRIBUTE_NAME` attribute in wp-admin (e.g. "500g") — it's matched
 * against PACK_OPTIONS by exact string, so the wp-admin attribute values
 * must be entered as literally "250g" / "500g" / "1kg" (case-sensitive) for
 * the site to recognize and label them consistently.
 */
export type PackVariation = {
  /** WooCommerce's variation id — this is what an order line item's `variation_id` must reference. */
  variationId: number;
  /** e.g. "500g" — see PACK_ATTRIBUTE_NAME. */
  weightLabel: string;
  /** Formatted VND, this variation's own price (never derived from the 250g price). */
  price: string;
  /** This one bag's weight in grams — parsed from `weightLabel` first (see parseWeightLabelToGrams), falling back to the variation's own WooCommerce `weight` field, then the site default. Deliberately NOT trusted purely from the wp-admin weight field, since it's easy for someone to set a variation's price but forget its weight — a wrong "500g"/"1kg" label parses safely, an unset weight field does not. */
  weightGrams: number;
  /** False when both the variation label and WooCommerce weight were absent or invalid. */
  weightKnown?: boolean;
  inStock: boolean;
  sku: string;
  /**
   * The variation's own regular (pre-sale) price, formatted — set only while
   * WooCommerce actually has a sale price lower than it. `price` above is
   * what the shopper pays, so this is purely the struck-through comparison
   * price (see toPackVariation in src/lib/products.ts).
   */
  regularPrice?: string;
  /** Same comparison price as a number, for "save N%" maths. */
  regularPriceVnd?: number;
  /**
   * Units left when WooCommerce manages stock for this variation (a limited
   * pack, e.g. a 10-pack sample promo); `null` when stock isn't tracked.
   */
  stockLeft?: number | null;
};

/**
 * Pack sizes at or below this many grams are samples, not a regular bag.
 * Used only to pick the pack the product page opens on — a sample pack is a
 * deliberate extra (usually a promo), so it must not become the default size
 * a shopper lands on when a normal bag is available.
 */
export const SAMPLE_PACK_MAX_GRAMS = 50;

/**
 * The pack a product page should preselect: the lightest in-stock normal bag,
 * falling back to the lightest in-stock pack, then to whatever exists (so an
 * out-of-stock product still opens on a real size rather than nothing).
 * Shared by the product detail panel and the quick-view modal so both open on
 * the same pack.
 */
export function defaultPackVariation<T extends { inStock: boolean; weightGrams: number }>(
  variations: T[],
): T | null {
  if (variations.length === 0) return null;
  const inStock = variations.filter((v) => v.inStock);
  const pool = inStock.length > 0 ? inStock : variations;
  const regularBags = pool.filter((v) => v.weightGrams > SAMPLE_PACK_MAX_GRAMS);
  const candidates = regularBags.length > 0 ? regularBags : pool;
  return [...candidates].sort((a, b) => a.weightGrams - b.weightGrams)[0] ?? null;
}

/**
 * Query-string parameter a product link can carry to open the page on a
 * specific pack instead of the default bag — used by the flash-sale popup,
 * whose offer is the 12g sample, so "Shop now" must land on 12g and not on
 * the 250g default. Accepts what a human would write in a URL
 * (`12g`, `250 g`, `1kg`) as well as a bare gram count (`12`).
 */
export const PACK_SIZE_PARAM = "package-size";

/**
 * The pack a URL asked for, or null when the parameter is absent, unreadable,
 * not one of this product's packs, or no longer in stock. Returning null
 * rather than the closest match is deliberate: a link that names a pack the
 * shopper cannot buy should fall back to `defaultPackVariation`'s normal
 * behaviour instead of silently opening on some other size.
 */
export function packVariationFromSizeParam<
  T extends { inStock: boolean; weightGrams: number; weightLabel: string },
>(variations: T[], raw: string | string[] | null | undefined): T | null {
  const value = (Array.isArray(raw) ? raw[0] : raw)?.trim().toLowerCase();
  if (!value) return null;

  const grams = parseWeightLabelToGrams(value)
    ?? (/^\d+(?:\.\d+)?$/.test(value) ? Math.round(Number.parseFloat(value)) : null);
  const match = grams != null
    ? variations.find((v) => v.weightGrams === grams && v.inStock)
    : variations.find((v) => v.weightLabel.trim().toLowerCase() === value && v.inStock);
  return match ?? null;
}

/**
 * The first limited pack (stock-managed variation) whose requested quantity
 * exceeds what is left, or null when every line fits. Requests are merged by
 * variation id first, so splitting the same pack across two grinds — or two
 * cart lines — cannot bypass its remaining stock. Pure (no WooCommerce I/O)
 * so both the cart resolver and its tests use the same rule.
 */
export function findOverRequestedPack(
  requests: {
    variationId: number;
    name: string;
    weightLabel: string;
    quantity: number;
    stockLeft: number | null;
  }[],
): { name: string; weightLabel: string; requested: number; stockLeft: number } | null {
  const merged = new Map<number, { name: string; weightLabel: string; requested: number; stockLeft: number | null }>();
  for (const request of requests) {
    const current = merged.get(request.variationId);
    if (current) {
      current.requested += request.quantity;
    } else {
      merged.set(request.variationId, {
        name: request.name,
        weightLabel: request.weightLabel,
        requested: request.quantity,
        stockLeft: request.stockLeft,
      });
    }
  }
  for (const pack of merged.values()) {
    if (pack.stockLeft != null && pack.requested > pack.stockLeft) {
      return {
        name: pack.name,
        weightLabel: pack.weightLabel,
        requested: pack.requested,
        stockLeft: pack.stockLeft,
      };
    }
  }
  return null;
}

/**
 * The WooCommerce product/variation attribute name that carries the pack
 * size. Must match exactly (Products → Attributes, or a product-local
 * custom attribute) what's entered in wp-admin when converting a product to
 * a Variable product — see the `variations` field on Bean above. Chosen to
 * match the "Trọng lượng" order line-item meta key already used for the
 * quantity-multiplier fallback (see the checkout API routes), so wp-admin
 * staff see one consistent label either way.
 */
export const PACK_ATTRIBUTE_NAME = "Trọng lượng";

/**
 * Parses a pack-size label like "250g" / "500g" / "1kg" / "1.5kg" back into
 * grams. Used to derive a WooCommerce variation's real shipping weight from
 * its size label rather than trusting a separate wp-admin "weight" field
 * that's easy to forget to fill in — see the comment on PackVariation.weightGrams.
 * Returns null for anything that doesn't match (e.g. a custom attribute
 * value that isn't a plain weight, or a typo) so the caller can fall back.
 */
/**
 * The wholesale unit price for one cart line, or `null` when no tier
 * applies. Only the 1kg pack (weightGrams === 1000) can hit a tier, once the
 * line's total weight reaches a tier's `minKg`; a 1kg bag is exactly one
 * unit, so the per-kg rate IS the per-bag unit price. Kept here (pure, no
 * WooCommerce I/O) so BOTH the authoritative server resolver
 * (resolveCartLines in src/lib/cart.ts) and the client-side display (cart
 * sidebar/subtotal) apply exactly the same math — the shopper sees the same
 * discounted line total the server will actually charge. Defensive against a
 * stale cached cart whose `bean` predates the `wholesaleTiers` field.
 */
export function wholesaleTierUnitPrice(
  bean: { wholesaleTiers?: Bean["wholesaleTiers"] },
  weightGrams: number,
  quantity: number,
): number | null {
  const tiers = bean.wholesaleTiers ?? [];
  if (weightGrams !== 1000 || tiers.length === 0) return null;
  const tier = [...tiers]
    .sort((a, b) => a.minKg - b.minKg)
    .filter((t) => quantity >= t.minKg)
    .at(-1);
  return tier?.pricePerKg ?? null;
}

export function parseWeightLabelToGrams(label: string): number | null {
  const match = /^(\d+(?:\.\d+)?)\s*(g|kg)$/i.exec(label.trim());
  if (!match) return null;
  const value = Number.parseFloat(match[1]);
  if (!Number.isFinite(value)) return null;
  return match[2].toLowerCase() === "kg" ? Math.round(value * 1000) : Math.round(value);
}

export const tagColors: Record<BeanTag, string> = {
  EVERYDAY: "#3E7248",
  SIGNATURE: "#C25E2E",
  "SINGLE ORIGIN": "#2C9E93",
  BLEND: "#E07B36",
  DECAF: "#8a7c63",
};

/* Bean data is NOT stored here — it's fetched live from WooCommerce on
   every request via src/lib/products.ts (getProducts() / getFeaturedProducts()),
   so a price, stock, category, attribute, or tag change in WooCommerce shows
   up on the site immediately with no re-sync step. This file only keeps the
   parts WooCommerce doesn't model: the tag→color mapping and the shop's
   filter chips below.

   `name`/`notes` on a live Bean are WooCommerce fallback text. Localized
   product copy prefers WooCommerce `_epic_product_copy_{locale}` metadata;
   src/locales/*.json under `products.<slug>` remains a migration fallback. */

export const coffeeFilters: ("All" | BeanTag)[] = [
  "All",
  "SINGLE ORIGIN",
  "SIGNATURE",
  "BLEND",
];

/**
 * Grind/brew-method preference — a prep instruction for the roastery (how
 * the beans should be ground before shipping), never a price or product
 * change. Selectable on the product page and editable per line in the cart;
 * threaded through checkout as WooCommerce order line-item meta so staff see
 * it when preparing the order (see resolveCartLines in src/lib/cart.ts and
 * the checkout API routes).
 *
 * `labelKey`/`fallback` follow the same pattern as the rest of the site's
 * copy: looked up via useI18n()/t() (client) or t(dict, key, fallback)
 * (server), with the Vietnamese copy living in locales/vi.json.
 */
export type GrindType = "phin" | "may" | "hat" | "coldbrew";

export const GRIND_OPTIONS: { value: GrindType; labelKey: string; fallback: string }[] = [
  { value: "phin", labelKey: "productDetail.grind.phin", fallback: "Phin filter" },
  { value: "may", labelKey: "productDetail.grind.may", fallback: "Espresso machine" },
  { value: "hat", labelKey: "productDetail.grind.hat", fallback: "Whole bean" },
  { value: "coldbrew", labelKey: "productDetail.grind.coldbrew", fallback: "Cold brew" },
];

/**
 * Whole bean — the "no processing decision made yet" default: it doesn't
 * commit the roastery to an irreversible grind before the customer has
 * chosen one. Swap to "phin" here (and reorder GRIND_OPTIONS above) if a
 * different default reflects how most customers actually order.
 */
export const DEFAULT_GRIND: GrindType = "hat";

export function isGrindType(value: unknown): value is GrindType {
  return typeof value === "string" && GRIND_OPTIONS.some((g) => g.value === value);
}

/**
 * Home brew method a bean is recommended for — this is the homepage's
 * customer-facing "shop by how you brew" filter (see BrewMethodShowcase),
 * distinct from GrindType above (a purchase-time prep instruction that
 * applies to every bean regardless of what it's tagged for here). Backed
 * 1:1 by a WooCommerce product tag of the same slug, assigned per product
 * in wp-admin — see BREW_METHOD_TAG_SLUGS in products.ts.
 */
export type BrewMethod = "pour-over" | "phin" | "cold-brew";

export const BREW_METHOD_OPTIONS: { value: BrewMethod; labelKey: string; fallback: string }[] = [
  { value: "pour-over", labelKey: "home.brewShowcase.pourOver", fallback: "Pour Over" },
  { value: "phin", labelKey: "home.brewShowcase.phin", fallback: "Phin" },
  { value: "cold-brew", labelKey: "home.brewShowcase.coldBrew", fallback: "Cold Brew" },
];

/**
 * Vietnamese label for a grind value, used server-side for the WooCommerce
 * order line-item note — wp-admin staff read Vietnamese regardless of which
 * storefront locale the customer shopped in.
 */
export const GRIND_LABELS_VI: Record<GrindType, string> = {
  phin: "Pha phin",
  may: "Pha máy",
  hat: "Nguyên hạt",
  coldbrew: "Pha Coldbrew",
};

/**
 * Roasting profile — which brew method the beans should be roasted for (a
 * roast curve/degree decision made before shipping), independent of
 * GrindType above (grind size is a separate prep step applied after the
 * beans are roasted). Not a price or stock change — selectable on the
 * product page/quick view and editable per line in the cart, and part of
 * a cart line's identity just like grind (see sameLine in CartContext.tsx).
 * Threaded through checkout as WooCommerce order line-item meta so staff
 * see which profile to pull when preparing the order (see resolveCartLines
 * in src/lib/cart.ts and the checkout API routes).
 *
 * `labelKey`/`fallback` follow the same pattern as GRIND_OPTIONS — looked
 * up via useI18n()/t() (client) or t(dict, key, fallback) (server), with
 * the Vietnamese copy living in locales/vi.json.
 */
export type RoastType = "phin" | "coldbrew" | "pourover" | "espresso";

export const ROASTING_OPTIONS: { value: RoastType; labelKey: string; fallback: string }[] = [
  { value: "phin", labelKey: "productDetail.roasting.phin", fallback: "For Phin" },
  { value: "coldbrew", labelKey: "productDetail.roasting.coldbrew", fallback: "For Cold Brew" },
  { value: "pourover", labelKey: "productDetail.roasting.pourover", fallback: "For Pour Over" },
  { value: "espresso", labelKey: "productDetail.roasting.espresso", fallback: "For Espresso" },
];

/** Phin is the most common everyday brew method for EPIC's customers — see DEFAULT_GRIND above for the same reasoning applied to grind. */
export const DEFAULT_ROASTING: RoastType = "phin";

export function isRoastType(value: unknown): value is RoastType {
  return typeof value === "string" && ROASTING_OPTIONS.some((r) => r.value === value);
}

/**
 * Vietnamese label for a roasting value, used server-side for the
 * WooCommerce order line-item note — same rationale as GRIND_LABELS_VI.
 */
export const ROASTING_LABELS_VI: Record<RoastType, string> = {
  phin: "Rang cho Phin",
  coldbrew: "Rang cho Coldbrew",
  pourover: "Rang cho Pour Over",
  espresso: "Rang cho Espresso",
};

/**
 * Pack-size FALLBACK for products that haven't been converted to a real
 * WooCommerce variable product yet (see `Bean.variations`/`PackVariation`
 * above) — "how many 250g bags one 'add to bag' action adds," presented as
 * a weight (250g / 500g / 1kg) rather than a bag count. Not a separate
 * WooCommerce product or variation: picking "2" simply sets the cart line's
 * quantity to 2, so price (unitPrice × quantity) and shipping weight
 * (weightGrams × quantity) work out correctly with zero backend changes —
 * see resolveCartLines/cartWeightGrams in src/lib/cart.ts.
 *
 * Once a product has real `variations` (converted to Variable + priced per
 * size in wp-admin), the product page and cart sidebar use THOSE instead of
 * this list — see ProductPurchase.tsx/CartSidebar.tsx. This array only
 * matters for a product still sitting as a plain Simple product.
 *
 * All three sizes are listed (so the pack-size selector row is visible on
 * both the product page and cart sidebar), but only 250g is `enabled` for
 * now — 500g/1kg render as disabled/"coming soon" buttons. Flip `enabled`
 * to true here (no other code changes needed) once those sizes are ready
 * to sell at a flat multiple of the 250g price; convert the product to a
 * real Variable product instead if it needs its own non-linear pricing.
 */
export const PACK_OPTIONS: { value: number; labelKey: string; fallback: string; enabled: boolean }[] = [
  { value: 1, labelKey: "productDetail.pack.one", fallback: "250g", enabled: true },
  { value: 2, labelKey: "productDetail.pack.two", fallback: "500g", enabled: false },
  { value: 4, labelKey: "productDetail.pack.four", fallback: "1kg", enabled: false },
];

export const roastSteps = [
  { id: "source", no: "01" },
  { id: "sort", no: "02" },
  { id: "roast", no: "03" },
  { id: "restPack", no: "04" },
];

/** Services that sit around the roast itself — the "bán bằng dịch vụ đi kèm"
 *  positioning from the 17-09-2026 sales meeting, shown on the roastery page. */
export const capabilities = [
  { id: "customRoast", no: "01" },
  { id: "privateLabel", no: "02" },
  { id: "cupping", no: "03" },
];

export const pourovers = [
  { id: "ethiopia-konga", name: "Ethiopia Konga", notes: "green apple, lemongrass", price: "70.000₫" },
  { id: "kenya-nyeri-aa", name: "Kenya Nyeri AA", notes: "tomato, lychee, bright", price: "75.000₫" },
  { id: "ethiopia-yirgacheffe", name: "Ethiopia Yirgacheffe", notes: "jasmine, lychee", price: "70.000₫" },
  { id: "colombia-pink-bourbon", name: "Colombia Pink Bourbon", notes: "berry, pineapple", price: "80.000₫" },
  { id: "peru-cajamarca", name: "Peru Cajamarca", notes: "caramel, red apple", price: "70.000₫" },
];

export const espresso = [
  { id: "ca-phe-sua-da", name: "Cà phê sữa đá", notes: "phin, condensed milk", price: "45.000₫" },
  { id: "espresso", name: "Espresso", notes: "house blend", price: "45.000₫" },
  { id: "cappuccino", name: "Cappuccino", notes: "silky microfoam", price: "55.000₫" },
  { id: "ca-phe-muoi", name: "Cà phê muối", notes: "salted cream", price: "55.000₫" },
  { id: "cold-brew", name: "Cold brew", notes: "18h steep", price: "60.000₫" },
  { id: "bac-xiu", name: "Bạc xỉu", notes: "milk-forward", price: "50.000₫" },
];

/**
 * Wholesale contact-form "topic" — lets a lead self-classify what they're
 * reaching out about (wholesale supply / private-label OEM / café setup &
 * training / something else) so the notification email the roastery gets
 * is triaged before anyone opens it. Mirrors the wholesale page's own
 * `services` list above 1:1 (wholesale/oem/setup), plus a catch-all "other"
 * for anything that doesn't fit those three.
 *
 * Same `value`/`labelKey`/`fallback` shape as GRIND_OPTIONS/PACK_OPTIONS —
 * looked up via useI18n()/t() in the form component.
 */
export type WholesaleTopic = "wholesale" | "oem" | "setup" | "other";

export const WHOLESALE_TOPIC_OPTIONS: { value: WholesaleTopic; labelKey: string; fallback: string }[] = [
  { value: "wholesale", labelKey: "wholesale.contact.formTopicWholesale", fallback: "Wholesale supply" },
  { value: "oem", labelKey: "wholesale.contact.formTopicOem", fallback: "Private label / OEM" },
  { value: "setup", labelKey: "wholesale.contact.formTopicSetup", fallback: "Café setup & training" },
  { value: "other", labelKey: "wholesale.contact.formTopicOther", fallback: "Something else" },
];

export const DEFAULT_WHOLESALE_TOPIC: WholesaleTopic = "wholesale";

export function isWholesaleTopic(value: unknown): value is WholesaleTopic {
  return typeof value === "string" && WHOLESALE_TOPIC_OPTIONS.some((o) => o.value === value);
}

/**
 * Vietnamese label for a topic value, used server-side (src/app/api/wholesale/route.ts)
 * so the admin notification email — read by EPIC staff — always shows a
 * Vietnamese topic regardless of which storefront locale the lead submitted
 * from. Same rationale as GRIND_LABELS_VI above.
 */
export const WHOLESALE_TOPIC_LABELS_VI: Record<WholesaleTopic, string> = {
  wholesale: "Cung cấp sỉ",
  oem: "Nhãn hàng riêng (OEM)",
  setup: "Setup quán & đào tạo",
  other: "Khác",
};

/**
 * Free-coffee-sample form's "favourite taste" — the three sample roasts the
 * roastery ships (two robusta processes and one Vietnamese arabica). Same
 * `value`/`labelKey`/`fallback` shape as the options above, looked up via
 * useI18n()/t() in the form component.
 */
export type SampleTaste = "robusta_natural" | "robusta_honey" | "arabica_vn";

export const SAMPLE_TASTE_OPTIONS: { value: SampleTaste; labelKey: string; fallback: string }[] = [
  { value: "robusta_natural", labelKey: "roastery.sample.tasteRobustaNatural", fallback: "Robusta Natural" },
  { value: "robusta_honey", labelKey: "roastery.sample.tasteRobustaHoney", fallback: "Robusta Honey" },
  { value: "arabica_vn", labelKey: "roastery.sample.tasteArabicaVn", fallback: "Arabica Việt Nam" },
];

export function isSampleTaste(value: unknown): value is SampleTaste {
  return typeof value === "string" && SAMPLE_TASTE_OPTIONS.some((o) => o.value === value);
}

/**
 * Vietnamese label for a taste value, used server-side
 * (src/app/api/sample/route.ts) so the admin notification email — read by
 * EPIC staff — always shows a Vietnamese label regardless of which storefront
 * locale the request was submitted from. Kept aligned with
 * Epic_Sample_Rest_Api::VALID_TASTES in the WordPress module.
 */
export const SAMPLE_TASTE_LABELS_VI: Record<SampleTaste, string> = {
  robusta_natural: "Robusta Natural",
  robusta_honey: "Robusta Honey",
  arabica_vn: "Arabica Việt Nam",
};

/**
 * Free-coffee-sample form's "brew style" — how the requester plans to brew
 * the sample, so the roastery can ship a matching grind/recipe card. Same
 * `value`/`labelKey`/`fallback` shape as SAMPLE_TASTE_OPTIONS.
 */
export type SampleBrew = "phin" | "espresso" | "coldbrew" | "pourover";

export const SAMPLE_BREW_OPTIONS: { value: SampleBrew; labelKey: string; fallback: string }[] = [
  { value: "phin", labelKey: "roastery.sample.brewPhin", fallback: "Pha Phin" },
  { value: "espresso", labelKey: "roastery.sample.brewEspresso", fallback: "Espresso" },
  { value: "coldbrew", labelKey: "roastery.sample.brewColdbrew", fallback: "Cold Brew" },
  { value: "pourover", labelKey: "roastery.sample.brewPourover", fallback: "Pour Over" },
];

export function isSampleBrew(value: unknown): value is SampleBrew {
  return typeof value === "string" && SAMPLE_BREW_OPTIONS.some((o) => o.value === value);
}

/**
 * Vietnamese label for a brew value, used server-side
 * (src/app/api/sample/route.ts) so the admin notification / thank-you emails
 * always show a Vietnamese label regardless of storefront locale. Kept
 * aligned with Epic_Sample_Rest_Api::VALID_BREWS in the WordPress module.
 */
export const SAMPLE_BREW_LABELS_VI: Record<SampleBrew, string> = {
  phin: "Pha Phin",
  espresso: "Espresso",
  coldbrew: "Cold Brew",
  pourover: "Pour Over",
};

export const services = [
  { id: "wholesale", no: "01" },
  { id: "blend", no: "02" },
  { id: "oem", no: "03" },
  { id: "setup", no: "04" },
  { id: "machines", no: "05" },
  { id: "tasting", no: "06" },
];

export const hours = [
  { id: "weekday", time: "7:00 – 22:30" },
  { id: "weekend", time: "7:00 – 22:30" },
  { id: "holiday", time: "8:00 – 22:00" },
];

export type NavChild = { href: string; key: string };
export type NavItem = { href: string; key: string; children?: NavChild[] };

export const navItems: NavItem[] = [
  { href: "/coffee", key: "coffee" },
  { href: "/promotion", key: "promotion" },
  {
    href: "/roastery",
    key: "roastery",
    children: [{ href: "/wholesale", key: "wholesale" }],
  },
  { href: "/shop", key: "shop" },
  { href: "/news", key: "news" },
  { href: "/events", key: "events" },
  { href: "/visit", key: "visit" },
  { href: "/contact", key: "contact" },
];

/**
 * Direct (in-person) consultations are offered in Ho Chi Minh City only, so
 * the /contact form's optional address block is validated against this.
 * Matched accent/case-insensitively against the post-merger province name
 * ("Thành phố Hồ Chí Minh"), mirroring the WordPress-side check in
 * epic-contact-requests/includes/class-rest-api.php::is_ho_chi_minh().
 */
export const HCMC_PROVINCE_NAME = "Thành phố Hồ Chí Minh";

export function isHoChiMinhProvince(name: string): boolean {
  const normalized = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
  return normalized.includes("ho chi minh");
}
