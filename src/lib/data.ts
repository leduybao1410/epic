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
  origin: string;
  notes: string;
  price: string;
  tag: BeanTag;
  /**
   * Shipping weight in grams, used for GHN fee calculation and shipment
   * creation. Defaults to 250 (a standard retail bag) — replace with the
   * real per-product weight once known.
   */
  weightGrams: number;
  inStock: boolean;
  /** Product photo URL from WooCommerce, or null if none is set there. */
  image: string | null;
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
   so a price or stock change in WooCommerce shows up on the site immediately
   with no re-sync step. This file only keeps the parts WooCommerce doesn't
   model: the tag→color mapping and the shop's filter chips below.

   `name`/`notes` on a live Bean are the English fallback text — the
   localized copy for each locale lives in src/locales/{en,vi}.json under
   products.<slug>, keyed by `slug`. */

export const coffeeFilters: ("All" | BeanTag)[] = [
  "All",
  "SINGLE ORIGIN",
  "SIGNATURE",
  "BLEND",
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
  { href: "/wholesale", key: "wholesale" },
  { href: "/visit", key: "visit" },
];
