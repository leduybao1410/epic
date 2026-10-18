import type { Locale } from "@/i18n/types";
import type { Bean } from "@/lib/data";
import { localizedProductCopy } from "@/lib/product-copy";
import { normalizeSearchText } from "@/lib/public-api/search-ranking";
import { getTranslations } from "@/i18n/locales";

export type SupportProductFilters = { slugs: string[]; weightGrams?: number; maxPriceVnd?: number };
export type SupportProductPack = { weightGrams: number; weightLabel: string; priceVnd: number; inStock: boolean };
export type SupportProductCard = {
  slug: string; name: string; description: string; notes: string; origin: string;
  image?: string; url: string; inStock: boolean; packs: SupportProductPack[]; priceAvailable: boolean;
};

const ALIASES: Array<[RegExp, string]> = [
  [/\bethi\b|\bethio\b|\bethiope?\b|\bethiopia\b|\bethiopian\b|эфиопия|इथियोपिया|埃塞俄比亚|エチオピア|에티오피아/gu, " ethiopia "],
  [/\byirgacheffe\b|\byirgachef\b/g, "yirgacheffe"],
  [/\bca phe\b|\bcafe\b/g, "coffee"],
  [/\bphin\b|\bfilter coffee\b/g, "phin"],
  [/\bcold brew\b/g, "coldbrew"],
  [/\bespresso\b/g, "espresso"],
];
const STOP_WORDS = new Set([
  "coffee", "cafe", "beans", "bean", "price", "prices", "cost", "how", "much", "what", "show", "find", "search", "recommend", "recommendation", "compare", "for", "the", "a", "an", "is", "of", "and", "please", "me",
  "ca", "phe", "gia", "bao", "nhieu", "cho", "toi", "loai", "nao", "hay", "giup", "minh", "voi", "so", "sanh", "re", "hon", "duoi", "khoang",
  "кофе", "цена", "сколько", "मूल्य", "कॉफी", "价格", "咖啡", "价格", "コーヒー", "価格", "커피", "가격",
]);
const VALID_WEIGHT_FILTERS = new Set([100, 250, 500, 1000, 1500, 2000]);

export function parseSupportProductFilters(value: unknown): SupportProductFilters {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { slugs: [] };
  const input = value as Record<string, unknown>;
  const slugs = Array.isArray(input.slugs)
    ? [...new Set(input.slugs.filter((slug): slug is string => typeof slug === "string" && /^[a-z0-9]+(?:-[a-z0-9]+){0,8}$/.test(slug)).slice(0, 3))]
    : [];
  const weightGrams = Number.isInteger(input.weightGrams) && VALID_WEIGHT_FILTERS.has(input.weightGrams as number) ? input.weightGrams as number : undefined;
  const maxPriceVnd = Number.isInteger(input.maxPriceVnd) && (input.maxPriceVnd as number) >= 50000 && (input.maxPriceVnd as number) <= 20000000 ? input.maxPriceVnd as number : undefined;
  return { slugs, ...(weightGrams ? { weightGrams } : {}), ...(maxPriceVnd ? { maxPriceVnd } : {}) };
}

export function parseSupportProductFiltersFromMessage(message: string): Pick<SupportProductFilters, "weightGrams" | "maxPriceVnd"> {
  const normalized = normalizeSearchText(message);
  const weight = /\b(\d+(?:\.\d+)?)\s*(g|kg)\b/i.exec(normalized);
  const weightValue = weight ? Math.round(Number(weight[1]) * (weight[2].toLowerCase() === "kg" ? 1000 : 1)) : undefined;
  const money = /(?:under|below|less than|budget|duoi|khoang|toi da|dưới|khoảng|tối đa)\s*(\d+(?:[.,]\d+)?)\s*(m|tr|million|k|nghin|ngan|đ|vnd)?\b/i.exec(normalized);
  let maxPriceVnd: number | undefined;
  if (money) {
    const raw = Number(money[1].replace(",", "."));
    const unit = money[2]?.toLowerCase();
    maxPriceVnd = Math.round(raw * (unit === "m" || unit === "tr" || unit === "million" ? 1000000 : unit === "k" || unit === "nghin" || unit === "ngan" ? 1000 : raw < 2000 ? 1000 : 1));
  }
  return {
    ...(weightValue && VALID_WEIGHT_FILTERS.has(weightValue) ? { weightGrams: weightValue } : {}),
    ...(maxPriceVnd && maxPriceVnd >= 50000 && maxPriceVnd <= 20000000 ? { maxPriceVnd } : {}),
  };
}

export function isCoffeeProductQuestion(message: string): boolean {
  const query = normalizeSearchText(message);
  if (/\b(opening hours|business hours|opening time|where is the cafe|cafe location|hours today|opening|hours|営業時間|영업시간|营业时间|время работы|खुलने का समय)\b/u.test(query)) return false;
  return /\b(coffee|bean|beans|espresso|phin|arabica|robusta|ethiopia|ethi|yirgacheffe|эфиопия|इथियोपिया|coffee price|ca phe|gia|price|prices|flavor|taste|brew|roast|coffee for|recommend|cheaper|compare|pack|500g|1kg)\b|咖啡|埃塞俄比亚|コーヒー|エチオピア|커피|에티오피아|кофе|कॉफी|咖啡价格|コーヒー価格|커피 가격/u.test(query)
    || /इथियोपिया|कॉफी|에티오피아|커피|エチオピア|コーヒー|埃塞俄比亚|咖啡/u.test(message);
}

export function isSupportProductAdviceQuestion(message: string, candidateCount: number): boolean {
  const query = normalizeSearchText(message);
  return /\b(recommend|recommendation|which|suit|suitable|compare|comparison|cheaper|cheapest|budget|under|below|for espresso|for phin|for pour over|for cold brew|better|difference|duoi|re|hon|phu hop|goi y|nen chon|so sanh|nao hop|tu van)\b|[?？].*[?？]|帮我推荐|推荐|比较|适合|比价|おすすめ|比較|合う|추천|비교|적합|рекоменд|сравн|подходит|рекомендац|कौन सा|तुलना|अनुशंसा/u.test(query)
    || (candidateCount > 1 && /\b(those|both|these|them|2|two|compare)\b|hai loai|hai san pham|so sanh/u.test(query));
}

export function isCheaperSupportProductQuestion(message: string): boolean {
  return /\b(anything cheaper|cheaper|lower budget|less expensive|more affordable|rẻ hơn|gia re hon|còn loại nào rẻ|更便宜|便宜一点|더 저렴|더 싼|もっと安い|安いもの|дешевле|सस्ता|सस्ती)\b/i.test(message);
}

function expandQuery(value: string): string {
  let expanded = value.toLocaleLowerCase();
  for (const [pattern, replacement] of ALIASES) expanded = expanded.replace(pattern, replacement);
  expanded = normalizeSearchText(expanded);
  for (const [pattern, replacement] of ALIASES) expanded = expanded.replace(pattern, replacement);
  return expanded;
}

function productFields(bean: Bean, locale: Locale) {
  const copy = localizedProductCopy(bean, getTranslations(locale), undefined, locale);
  return {
    name: copy.name,
    keywords: [bean.name, bean.slug.replace(/-/g, " "), bean.origin, bean.notes, ...bean.country, ...bean.region, ...bean.variety, ...bean.process, ...bean.brewMethods],
    body: [copy.description.join(" "), copy.excerpt.join(" "), bean.description.join(" "), bean.excerpt.join(" ")].join(" "),
    notes: copy.notes,
  };
}

function scoreProduct(bean: Bean, query: string, locale: Locale): number {
  const fields = productFields(bean, locale);
  const expanded = expandQuery(query);
  const tokens = expanded.split(" ").filter((token) => token.length > 1 && !STOP_WORDS.has(token));
  if (!tokens.length) return 0;
  const title = normalizeSearchText(fields.name);
  const slug = normalizeSearchText(bean.slug.replace(/-/g, " "));
  const attributes = normalizeSearchText(fields.keywords.join(" "));
  const body = normalizeSearchText(`${fields.body} ${fields.notes}`);
  let score = 0;
  for (const token of tokens) {
    if (title.split(" ").includes(token)) score += 12;
    else if (slug.split(" ").includes(token)) score += 10;
    else if (attributes.split(" ").includes(token)) score += 5;
    else if (body.split(" ").includes(token)) score += 1;
    else if (token.length >= 4 && title.split(" ").some((word) => word.startsWith(token))) score += 8;
  }
  if (title === expanded) score += 40;
  return score;
}

function verifiedPacks(bean: Bean): SupportProductPack[] {
  if (bean.productType === "variable") {
    return bean.variations.flatMap((variation) => {
      const priceVnd = Number(variation.price.replace(/[^\d]/g, ""));
      if (variation.weightKnown === false || !variation.weightGrams || priceVnd <= 0) return [];
      return [{ weightGrams: variation.weightGrams, weightLabel: variation.weightLabel, priceVnd, inStock: variation.inStock }];
    });
  }
  if (!bean.weightKnown) return [];
  const priceVnd = Number(bean.price.replace(/[^\d]/g, ""));
  const weightLabel = bean.weightGrams % 1000 === 0 ? `${bean.weightGrams / 1000}kg` : `${bean.weightGrams}g`;
  return priceVnd > 0 ? [{ weightGrams: bean.weightGrams, weightLabel, priceVnd, inStock: bean.inStock }] : [];
}

function toCard(bean: Bean, locale: Locale, filters: SupportProductFilters): SupportProductCard | null {
  const copy = localizedProductCopy(bean, getTranslations(locale), undefined, locale);
  let packs = verifiedPacks(bean);
  if (filters.weightGrams) packs = packs.filter((pack) => pack.weightGrams === filters.weightGrams);
  if (filters.maxPriceVnd) packs = packs.filter((pack) => pack.priceVnd <= filters.maxPriceVnd!);
  if ((filters.weightGrams || filters.maxPriceVnd) && !packs.length) return null;
  packs = packs.sort((a, b) => Number(b.inStock) - Number(a.inStock) || a.priceVnd - b.priceVnd);
  let image: string | undefined;
  if (bean.image) {
    try {
      const parsed = new URL(bean.image);
      if (parsed.protocol === "https:" && parsed.hostname === "admin.epicroastery.coffee" && parsed.pathname.startsWith("/wp-content/uploads/")) image = parsed.toString();
    } catch { /* omit an invalid image URL from this public projection */ }
  }
  return {
    slug: bean.slug, name: copy.name, description: (copy.excerpt[0] || copy.description[0] || "").slice(0, 240),
    notes: copy.notes.slice(0, 180), origin: bean.origin.slice(0, 180), ...(image ? { image } : {}),
    url: `/${locale}/coffee/${encodeURIComponent(bean.slug)}`, inStock: packs.some((pack) => pack.inStock) || (!packs.length && bean.inStock),
    packs: packs.slice(0, 8), priceAvailable: packs.length > 0,
  };
}

export function getSupportProductSearch(beans: Bean[], query: string, locale: Locale, filters: Partial<SupportProductFilters> = {}): { products: SupportProductCard[]; matchedCount: number } {
  const safeFilters = { ...filters, slugs: filters.slugs ?? [] };
  const scores = beans.map((bean) => ({ bean, score: safeFilters.slugs.includes(bean.slug) ? 1000 : scoreProduct(bean, query, locale) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || Number(b.bean.inStock) - Number(a.bean.inStock) || a.bean.slug.localeCompare(b.bean.slug));
  const cards = scores.flatMap(({ bean }) => {
    const card = toCard(bean, locale, safeFilters);
    return card ? [card] : [];
  });
  return { products: cards.slice(0, 3), matchedCount: cards.length };
}

export function getCheaperSupportProducts(beans: Bean[], referenceSlugs: string[], locale: Locale): SupportProductCard[] {
  const references = beans.filter((bean) => referenceSlugs.includes(bean.slug));
  const referencePrices = references.flatMap((bean) => verifiedPacks(bean).filter((pack) => pack.inStock).map((pack) => pack.priceVnd));
  const ceiling = Math.min(...referencePrices);
  if (!Number.isFinite(ceiling)) return [];
  const same = (left: string[], right: string[]) => left.some((item) => right.some((other) => normalizeSearchText(item) === normalizeSearchText(other)));
  const candidates = beans.flatMap((bean) => {
    if (referenceSlugs.includes(bean.slug)) return [];
    const card = toCard(bean, locale, { slugs: [] });
    if (!card?.inStock) return [];
    const cheapest = card.packs.filter((pack) => pack.inStock).reduce((min, pack) => Math.min(min, pack.priceVnd), Number.POSITIVE_INFINITY);
    if (!Number.isFinite(cheapest) || cheapest >= ceiling) return [];
    const relevance = references.reduce((best, reference) => Math.max(best,
      (same(bean.country, reference.country) ? 5 : 0)
      + (same(bean.region, reference.region) ? 4 : 0)
      + (same(bean.variety, reference.variety) ? 3 : 0)
      + (same(bean.process, reference.process) ? 2 : 0)
      + (same(bean.brewMethods, reference.brewMethods) ? 2 : 0)
      + (bean.tag === reference.tag ? 1 : 0)), 0);
    return [{ card, relevance, cheapest }];
  });
  return candidates.sort((a, b) => b.relevance - a.relevance || a.cheapest - b.cheapest || a.card.slug.localeCompare(b.card.slug)).slice(0, 3).map(({ card }) => card);
}
