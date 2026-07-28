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

export const filterLabels: Record<"All" | BeanTag, string> = {
  All: "All",
  EVERYDAY: "Everyday",
  SIGNATURE: "Signature",
  "SINGLE ORIGIN": "Single Origin",
  BLEND: "Blends",
  DECAF: "Decaf",
};

export const roastSteps = [
  {
    no: "01",
    title: "Source",
    body: "Green beans from Cầu Đất and a catalogued single-origin network.",
  },
  {
    no: "02",
    title: "Sort",
    body: "Hand-checked and graded before every roast.",
  },
  {
    no: "03",
    title: "Roast",
    body: "Profiled cup by cup on the drum, dialled since 2014.",
  },
  {
    no: "04",
    title: "Rest & pack",
    body: "Rested for peak flavour, then packed to order.",
  },
];

export const pourovers = [
  { name: "Ethiopia Konga", notes: "green apple, lemongrass", price: "70.000₫" },
  { name: "Kenya Nyeri AA", notes: "tomato, lychee, bright", price: "75.000₫" },
  { name: "Ethiopia Yirgacheffe", notes: "jasmine, lychee", price: "70.000₫" },
  { name: "Colombia Pink Bourbon", notes: "berry, pineapple", price: "80.000₫" },
  { name: "Peru Cajamarca", notes: "caramel, red apple", price: "70.000₫" },
];

export const espresso = [
  { name: "Cà phê sữa đá", notes: "phin, condensed milk", price: "45.000₫" },
  { name: "Espresso", notes: "house blend", price: "45.000₫" },
  { name: "Cappuccino", notes: "silky microfoam", price: "55.000₫" },
  { name: "Cà phê muối", notes: "salted cream", price: "55.000₫" },
  { name: "Cold brew", notes: "18h steep", price: "60.000₫" },
  { name: "Bạc xỉu", notes: "milk-forward", price: "50.000₫" },
];

export const services = [
  {
    no: "01 / WHOLESALE",
    title: "Roasted to spec",
    body: "House labels or bespoke profiles, roasted fresh and delivered on a schedule that fits your bar.",
  },
  {
    no: "02 / OEM",
    title: "Private label",
    body: "Your brand, our roastery — full private-label packaging, from small runs to retail volume.",
  },
  {
    no: "03 / SET-UP",
    title: "Equipment & training",
    body: "Café set-up, grinder dial-in, brew recipes and hands-on barista training for your team.",
  },
];

export const hours = [
  { day: "Monday – Friday", time: "7:00 – 22:30" },
  { day: "Saturday – Sunday", time: "7:00 – 22:30" },
  { day: "Public holidays", time: "8:00 – 22:00" },
];

export const navItems = [
  { href: "/coffee", label: "Our Coffee" },
  { href: "/roastery", label: "The Roastery" },
  { href: "/menu", label: "Café & Menu" },
  { href: "/wholesale", label: "Wholesale" },
  { href: "/visit", label: "Visit" },
];
