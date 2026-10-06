import "server-only";
import type { Bean, BeanTag, BrewMethod } from "@/lib/data";
import { getTranslations } from "@/i18n/locales";
import { localizedProductCopy } from "@/lib/product-copy";
import type { Locale } from "@/i18n/types";
import { SITE_URL } from "@/lib/seo";
import { localizePath } from "@/i18n/paths";
import { parseVndPrice } from "@/lib/currency";
import { expandQuery, scoreMatch } from "@/lib/public-api/synonyms";

/**
 * Public (bot-facing) projection of a `Bean`. Critically, this NEVER includes
 * `Bean.wholesaleTiers` — the per-kg B2B rates the shop edits in wp-admin are
 * private. Wholesale is advertised as quote-only (see `PublicWholesale`).
 * The shape is stable and documented by the OpenAPI spec; internal fields
 * (wholesaleTiers, exact WooCommerce meta) are stripped here so a future
 * `Bean` addition can't accidentally leak.
 */

export const WHOLESALE_MIN_KG = 5;
export const WHOLESALE_QUOTE_PATH = "/api/public/v1/quote-requests";

export type PublicPack = {
  weightLabel: string;
  price: string;
  priceVnd: number;
  weightGrams: number;
  inStock: boolean;
  sku: string;
};

export type PublicWholesale = {
  available: true;
  minimumKg: number;
  pricing: "quote_only";
  how: string;
};

export type PublicPricing = {
  currency: "VND";
  packs: PublicPack[];
  wholesale: PublicWholesale;
};

export type PublicCoffee = {
  id: number;
  slug: string;
  name: string;
  tag: BeanTag;
  origin: string;
  notes: string;
  variety: string[];
  country: string[];
  region: string[];
  elevation: string[];
  process: string[];
  brewMethods: BrewMethod[];
  inStock: boolean;
  image: string | null;
  images: string[];
  url: string;
  pricing: PublicPricing;
};

export type PublicCoffeeDetail = PublicCoffee & {
  description: string[];
  excerpt: string[];
  relatedSlugs: string[];
  /** Approved-review aggregate — null when the product has no reviews yet. */
  rating: { value: number; count: number } | null;
  /** Latest approved reviews (capped), matching the page + JSON-LD. */
  reviews: { author: string; rating: number; title: string; body: string; date: string }[];
  /** Product FAQ from src/lib/faq.ts — the same Q&A the page marks up. */
  faq: { question: string; answer: string }[];
};

function weightLabel(grams: number): string {
  if (grams >= 1000 && grams % 1000 === 0) return `${grams / 1000}kg`;
  if (grams > 1000) return `${(grams / 1000).toFixed(1)}kg`;
  return `${grams}g`;
}

function toPacks(bean: Bean): PublicPack[] {
  if (bean.variations.length > 0) {
    return bean.variations.map((v) => ({
      weightLabel: v.weightLabel,
      price: v.price,
      priceVnd: parseVndPrice(v.price),
      weightGrams: v.weightGrams,
      inStock: v.inStock,
      sku: v.sku,
    }));
  }
  return [
    {
      weightLabel: weightLabel(bean.weightGrams),
      price: bean.price,
      priceVnd: parseVndPrice(bean.price),
      weightGrams: bean.weightGrams,
      inStock: bean.inStock,
      sku: "",
    },
  ];
}

export function toPublicCoffee(bean: Bean, lang: Locale): PublicCoffee {
  const dict = getTranslations(lang);
  // WordPress product metadata is preferred; locale dictionaries remain the
  // fallback while existing product copy is being migrated.
  const copy = localizedProductCopy(bean, dict, undefined, lang);

  return {
    id: bean.id,
    slug: bean.slug,
    name: copy.name,
    tag: bean.tag,
    origin: bean.origin,
    notes: copy.notes,
    variety: bean.variety,
    country: bean.country,
    region: bean.region,
    elevation: bean.elevation,
    process: bean.process,
    brewMethods: bean.brewMethods,
    inStock: bean.inStock,
    image: bean.image,
    images: bean.images,
    url: `${SITE_URL}${localizePath(`/coffee/${bean.slug}`, lang)}`,
    pricing: {
      currency: "VND",
      packs: toPacks(bean),
      wholesale: {
        available: true,
        minimumKg: WHOLESALE_MIN_KG,
        pricing: "quote_only",
        how: `POST ${WHOLESALE_QUOTE_PATH}`,
      },
    },
  };
}

export function toPublicCoffeeDetail(
  bean: Bean,
  lang: Locale,
  relatedSlugs: string[],
  extras?: {
    rating?: PublicCoffeeDetail["rating"];
    reviews?: PublicCoffeeDetail["reviews"];
    faq?: PublicCoffeeDetail["faq"];
  },
): PublicCoffeeDetail {
  const copy = localizedProductCopy(bean, getTranslations(lang), undefined, lang);
  return {
    ...toPublicCoffee(bean, lang),
    description: copy.description,
    excerpt: copy.excerpt,
    relatedSlugs,
    rating: extras?.rating ?? null,
    reviews: extras?.reviews ?? [],
    faq: extras?.faq ?? [],
  };
}

/** Cheapest sellable pack price in VND — the number minPrice/maxPrice filter on. */
export function minPackPriceVnd(bean: Bean): number {
  const prices = toPacks(bean)
    .map((p) => p.priceVnd)
    .filter((n) => n > 0);
  return prices.length > 0 ? Math.min(...prices) : 0;
}

export type CoffeeFilters = {
  q?: string;
  country?: string;
  region?: string;
  variety?: string;
  process?: string;
  tag?: string;
  brew?: string;
  inStock?: boolean;
  minPrice?: number;
  maxPrice?: number;
};

function parseNumber(value: string | null): number | undefined {
  if (!value) return undefined;
  const n = Number.parseInt(value.replace(/[^\d]/g, ""), 10);
  return Number.isFinite(n) ? n : undefined;
}

export function parseCoffeeFilters(url: URL): CoffeeFilters {
  const p = url.searchParams;
  const inStockRaw = p.get("inStock") ?? p.get("in_stock") ?? "";
  const inStock =
    inStockRaw === "" ? undefined : ["1", "true", "yes", "instock"].includes(inStockRaw.toLowerCase());
  return {
    q: p.get("q")?.trim() || undefined,
    country: p.get("country")?.trim() || undefined,
    region: p.get("region")?.trim() || undefined,
    variety: p.get("variety")?.trim() || undefined,
    process: p.get("process")?.trim() || undefined,
    tag: p.get("tag")?.trim() || undefined,
    brew: p.get("brew")?.trim() || undefined,
    inStock,
    minPrice: parseNumber(p.get("minPrice") ?? p.get("min_price")),
    maxPrice: parseNumber(p.get("maxPrice") ?? p.get("max_price")),
  };
}

const loose = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/-/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** True when `query` (comma-separated list allowed) matches any of `values`. */
function facetMatches(values: string[], query?: string): boolean {
  if (!query) return true;
  const wanted = query.split(",").map(loose).filter(Boolean);
  if (wanted.length === 0) return true;
  const have = values.map(loose);
  return wanted.some((w) => have.some((h) => h === w || h.includes(w) || w.includes(h)));
}

function beanHaystack(bean: Bean, lang: Locale): string {
  const copy = localizedProductCopy(bean, getTranslations(lang), undefined, lang);
  return [
    copy.name,
    bean.slug,
    bean.origin,
    bean.tag,
    copy.notes,
    ...bean.variety,
    ...bean.country,
    ...bean.region,
    ...bean.process,
    ...bean.elevation,
    ...bean.brewMethods,
  ].join(" ");
}

/**
 * Filters the live catalog. Returns beans in relevance order when `q` is set
 * (highest score first, stable otherwise), preserving the shop's own
 * menu_order when it isn't.
 */
export function filterCoffee(
  beans: Bean[],
  filters: CoffeeFilters,
  lang: Locale,
): Bean[] {
  const terms = filters.q ? expandQuery(filters.q) : [];

  const matched = beans.filter((bean) => {
    if (filters.inStock !== undefined && bean.inStock !== filters.inStock) return false;
    if (!facetMatches(bean.country, filters.country)) return false;
    if (!facetMatches(bean.region, filters.region)) return false;
    if (!facetMatches(bean.variety, filters.variety)) return false;
    if (!facetMatches(bean.process, filters.process)) return false;
    if (!facetMatches([bean.tag], filters.tag)) return false;
    if (!facetMatches(bean.brewMethods, filters.brew)) return false;

    if (filters.minPrice !== undefined || filters.maxPrice !== undefined) {
      const price = minPackPriceVnd(bean);
      if (price <= 0) return false;
      if (filters.minPrice !== undefined && price < filters.minPrice) return false;
      if (filters.maxPrice !== undefined && price > filters.maxPrice) return false;
    }

    if (terms.length > 0 && scoreMatch(beanHaystack(bean, lang), terms) <= 0) return false;
    return true;
  });

  if (terms.length === 0) return matched;

  return matched
    .map((bean) => ({ bean, score: scoreMatch(beanHaystack(bean, lang), terms) }))
    .sort((a, b) => b.score - a.score)
    .map(({ bean }) => bean);
}
