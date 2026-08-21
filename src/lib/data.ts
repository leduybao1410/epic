export type BeanTag =
  | "EVERYDAY"
  | "SIGNATURE"
  | "SINGLE ORIGIN"
  | "BLEND"
  | "DECAF";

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
  slug: string;
  name: string;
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
   * on the shop grid/detail page actually comes from
   * `products.<slug>.notes` in src/locales/{en,vi}.json when present —
   * this field is the live fallback used when no locale override exists
   * (e.g. a brand-new product with no translated copy yet).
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
   * Shipping weight in grams, used for GHN fee calculation and shipment
   * creation. Defaults to 250 (a standard retail bag) — replace with the
   * real per-product weight once known.
   */
  weightGrams: number;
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
};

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

   `name`/`notes` on a live Bean are the English fallback text — the
   localized copy for each locale lives in src/locales/{en,vi}.json under
   products.<slug>, keyed by `slug`. */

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
 * Pack-size options — how many 250g bags one "add to bag" action adds. Not
 * a separate WooCommerce product or variation: picking "2" simply sets the
 * cart line's quantity to 2, so price (unitPrice × quantity) and shipping
 * weight (weightGrams × quantity) already work correctly with zero backend
 * changes — see resolveCartLines/cartWeightGrams in src/lib/cart.ts.
 *
 * Only "1 Túi 250g" for now (kept as a list, not a single constant, so a
 * "2 Túi 250g" / "4 Túi 250g" combo can be added back later just by
 * appending entries here — see productDetail.pack.two in locales/{en,vi}.json,
 * already translated and just unused while this list has one entry).
 */
export const PACK_OPTIONS: { value: number; labelKey: string; fallback: string }[] = [
  { value: 1, labelKey: "productDetail.pack.one", fallback: "1 Bag · 250g" },
];

export const roastSteps = [
  { id: "source", no: "01" },
  { id: "sort", no: "02" },
  { id: "roast", no: "03" },
  { id: "restPack", no: "04" },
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

export const services = [
  { id: "wholesale", no: "01" },
  { id: "oem", no: "02" },
  { id: "setup", no: "03" },
];

export const hours = [
  { id: "weekday", time: "7:00 – 22:30" },
  { id: "weekend", time: "7:00 – 22:30" },
  { id: "holiday", time: "8:00 – 22:00" },
];

export const navItems = [
  { href: "/coffee", key: "coffee" },
  { href: "/roastery", key: "roastery" },
  { href: "/menu", key: "menu" },
  { href: "/news", key: "news" },
  { href: "/wholesale", key: "wholesale" },
  { href: "/visit", key: "visit" },
];
