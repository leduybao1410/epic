export type BeanTag =
  | "EVERYDAY"
  | "SIGNATURE"
  | "SINGLE ORIGIN"
  | "BLEND"
  | "DECAF";

export type Bean = {
  slug: string;
  name: string;
  origin: string;
  notes: string;
  price: string;
  tag: BeanTag;
};

export const tagColors: Record<BeanTag, string> = {
  EVERYDAY: "#3E7248",
  SIGNATURE: "#C25E2E",
  "SINGLE ORIGIN": "#2C9E93",
  BLEND: "#E07B36",
  DECAF: "#8a7c63",
};

/* `name`/`notes` are the English fallback text — the localized copy for each
   locale lives in src/locales/{en,vi}.json under products.<slug>, keyed by
   `slug`. `origin`, `price`, and `tag` are locale-independent. */
export const beans: Bean[] = [
  {
    slug: "phin-home",
    name: "Phin Home",
    origin: "CẦU ĐẤT · ROBUSTA",
    notes: "Everyday phin — dark chocolate, bold",
    price: "95.000₫",
    tag: "EVERYDAY",
  },
  {
    slug: "robusta-honey",
    name: "Robusta Honey",
    origin: "CẦU ĐẤT · HONEY",
    notes: "Sweet, deep finish, bold body",
    price: "150.000₫",
    tag: "SIGNATURE",
  },
  {
    slug: "arabica-honey",
    name: "Arabica Honey",
    origin: "CẦU ĐẤT · HONEY",
    notes: "Chocolate, full body, long finish",
    price: "165.000₫",
    tag: "SIGNATURE",
  },
  {
    slug: "arabica-washed",
    name: "Arabica Washed",
    origin: "CẦU ĐẤT · WASHED",
    notes: "Clean, floral, gentle acidity",
    price: "170.000₫",
    tag: "SINGLE ORIGIN",
  },
  {
    slug: "ethiopia-konga",
    name: "Ethiopia Konga",
    origin: "YIRGACHEFFE · NATURAL",
    notes: "Green apple, lemongrass, citrus",
    price: "210.000₫",
    tag: "SINGLE ORIGIN",
  },
  {
    slug: "ethiopia-yirgacheffe",
    name: "Ethiopia Yirgacheffe",
    origin: "YIRGACHEFFE · WASHED",
    notes: "Jasmine, lychee, bergamot",
    price: "210.000₫",
    tag: "SINGLE ORIGIN",
  },
  {
    slug: "kenya-nyeri-aa",
    name: "Kenya Nyeri AA",
    origin: "NYERI · WASHED",
    notes: "Tomato, lychee, bright & juicy",
    price: "235.000₫",
    tag: "SINGLE ORIGIN",
  },
  {
    slug: "colombia-pink-bourbon",
    name: "Colombia Pink Bourbon",
    origin: "HUILA · WASHED",
    notes: "Berry, pineapple, syrupy",
    price: "230.000₫",
    tag: "SINGLE ORIGIN",
  },
  {
    slug: "peru-cajamarca",
    name: "Peru Cajamarca",
    origin: "CAJAMARCA · WASHED",
    notes: "Caramel, red apple, balanced",
    price: "215.000₫",
    tag: "SINGLE ORIGIN",
  },
  {
    slug: "house-espresso",
    name: "House Espresso",
    origin: "BLEND · ROBUSTA + ARABICA",
    notes: "Cocoa, brown sugar, thick crema",
    price: "160.000₫",
    tag: "BLEND",
  },
  {
    slug: "decaf-da-lat",
    name: "Decaf Đà Lạt",
    origin: "CẦU ĐẤT · SWISS WATER",
    notes: "Nutty, smooth, caffeine-free",
    price: "175.000₫",
    tag: "DECAF",
  },
];

export const featuredBeans = [beans[1], beans[4], beans[2]];

export const coffeeFilters: ("All" | BeanTag)[] = [
  "All",
  "SINGLE ORIGIN",
  "SIGNATURE",
  "BLEND",
  "DECAF",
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
