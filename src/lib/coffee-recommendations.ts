import type { Bean, GrindType, RoastType } from "@/lib/data";
import { hasCoffeePreparationOptions } from "@/lib/product-preparation";

export type TasteProfile = "phin-espresso" | "pourover-coldbrew";
export type BrewPreset = "phin" | "espresso" | "pourover" | "coldbrew";

export const TASTE_PARAM = "taste";
export const COUNTRY_PARAM = "country";
export const BREW_PARAM = "brew";

export const FEATURED_ORIGINS = [
  "Vietnam",
  "Brazil",
  "Ethiopia",
  "Kenya",
  "Colombia",
] as const;

export type FeaturedOrigin = (typeof FEATURED_ORIGINS)[number];

export const BREW_PRESET_DEFAULTS: Record<
  BrewPreset,
  { grind: GrindType; roasting: RoastType }
> = {
  phin: { grind: "phin", roasting: "phin" },
  espresso: { grind: "may", roasting: "espresso" },
  pourover: { grind: "hat", roasting: "pourover" },
  coldbrew: { grind: "coldbrew", roasting: "coldbrew" },
};

export const TASTE_DEFAULT_BREW: Record<TasteProfile, BrewPreset> = {
  "phin-espresso": "phin",
  "pourover-coldbrew": "pourover",
};

const TASTE_PROFILES = new Set<string>(["phin-espresso", "pourover-coldbrew"]);
const BREW_PRESETS = new Set<string>(["phin", "espresso", "pourover", "coldbrew"]);

const DIVERSE_ORIGIN_PRIORITY = [
  "ethiopia",
  "kenya",
  "colombia",
  "vietnam",
  "brazil",
  "guatemala",
  "peru",
  "nicaragua",
] as const;

function firstParam(raw: string | string[] | null | undefined): string {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return typeof value === "string" ? value.trim() : "";
}

function normalizeCountryText(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function compactCountryText(value: string): string {
  return normalizeCountryText(value).replace(/\s+/g, "");
}

export function parseTasteProfile(
  raw: string | string[] | null | undefined,
): TasteProfile | null {
  const value = firstParam(raw).toLowerCase();
  return TASTE_PROFILES.has(value) ? (value as TasteProfile) : null;
}

export function parseBrewPreset(
  raw: string | string[] | null | undefined,
): BrewPreset | null {
  const value = firstParam(raw).toLowerCase();
  return BREW_PRESETS.has(value) ? (value as BrewPreset) : null;
}

export function parseOriginCountry(
  raw: string | string[] | null | undefined,
): string | null {
  const value = firstParam(raw);
  return value.length > 0 ? value : null;
}

export function isRobustaBean(
  bean: Pick<Bean, "variety" | "slug" | "name">,
): boolean {
  if (bean.variety.some((v) => /robusta/i.test(v))) {
    return true;
  }
  return /robusta/i.test(bean.slug) || /robusta/i.test(bean.name);
}

export function isBlendBean(bean: Pick<Bean, "tag">): boolean {
  return bean.tag === "BLEND";
}

export function isSingleOriginNonRobusta(
  bean: Pick<Bean, "id" | "slug" | "name" | "tag" | "variety">,
): boolean {
  return (
    bean.tag !== "BLEND" &&
    hasCoffeePreparationOptions(bean) &&
    !isRobustaBean(bean)
  );
}

export function matchesTasteProfile(
  bean: Pick<Bean, "id" | "slug" | "name" | "tag" | "variety">,
  taste: TasteProfile,
): boolean {
  return taste === "phin-espresso"
    ? isBlendBean(bean)
    : isSingleOriginNonRobusta(bean);
}

export function matchesOriginCountry(
  bean: Pick<Bean, "country" | "origin" | "slug" | "name">,
  country: string,
): boolean {
  const target = normalizeCountryText(country);
  const compactTarget = compactCountryText(country);
  if (!target || !compactTarget) return false;

  const countries = bean.country.map((c) => c.trim()).filter(Boolean);
  if (countries.length > 0) {
    return countries.some((entry) => {
      const normalized = normalizeCountryText(entry);
      return normalized === target || compactCountryText(entry) === compactTarget;
    });
  }

  const fallbackFields = [bean.origin, bean.name, bean.slug];
  return fallbackFields.some((field) => {
    const normalized = normalizeCountryText(field);
    if (!normalized) return false;
    return (
      normalized.includes(target) ||
      compactCountryText(field).includes(compactTarget)
    );
  });
}

function sortInStockFirst<T extends { inStock: boolean }>(beans: T[]): T[] {
  return [...beans].sort((a, b) => Number(b.inStock) - Number(a.inStock));
}

function primaryOriginKey(
  bean: Pick<Bean, "country" | "origin" | "slug" | "name">,
): string {
  const explicit = bean.country.find((c) => c.trim().length > 0);
  if (explicit) {
    return compactCountryText(explicit);
  }
  for (const preferred of DIVERSE_ORIGIN_PRIORITY) {
    if (matchesOriginCountry(bean, preferred)) {
      return preferred;
    }
  }
  return "";
}

function orderWithDiverseOrigins(beans: Bean[]): Bean[] {
  if (beans.length <= 1) return [...beans];

  const picked: Bean[] = [];
  const usedIds = new Set<number>();
  const usedOrigins = new Set<string>();

  for (const preferred of DIVERSE_ORIGIN_PRIORITY) {
    const match = beans.find(
      (bean) => !usedIds.has(bean.id) && primaryOriginKey(bean) === preferred,
    );
    if (match) {
      picked.push(match);
      usedIds.add(match.id);
      usedOrigins.add(preferred);
    }
  }

  for (const bean of beans) {
    if (usedIds.has(bean.id)) continue;
    const originKey = primaryOriginKey(bean);
    if (originKey && !usedOrigins.has(originKey)) {
      picked.push(bean);
      usedIds.add(bean.id);
      usedOrigins.add(originKey);
    }
  }

  for (const bean of beans) {
    if (usedIds.has(bean.id)) continue;
    picked.push(bean);
    usedIds.add(bean.id);
  }

  return picked;
}

export function recommendBeansForTaste(
  beans: Bean[],
  taste: TasteProfile,
  options?: { inStockOnly?: boolean; limit?: number; diverseOrigins?: boolean },
): Bean[] {
  let matching = beans.filter((bean) => matchesTasteProfile(bean, taste));
  if (options?.inStockOnly) {
    matching = matching.filter((bean) => bean.inStock);
  }

  let ordered: Bean[];
  if (options?.diverseOrigins) {
    const inStock = matching.filter((bean) => bean.inStock);
    const outOfStock = matching.filter((bean) => !bean.inStock);
    ordered = [
      ...orderWithDiverseOrigins(inStock),
      ...orderWithDiverseOrigins(outOfStock),
    ];
  } else {
    ordered = sortInStockFirst(matching);
  }

  if (options?.limit !== undefined) {
    return ordered.slice(0, Math.max(0, options.limit));
  }
  return ordered;
}

export function partitionBeansByTaste(beans: Bean[]): {
  phinEspresso: Bean[];
  pouroverColdbrew: Bean[];
  other: Bean[];
} {
  const phinEspresso: Bean[] = [];
  const pouroverColdbrew: Bean[] = [];
  const other: Bean[] = [];

  for (const bean of beans) {
    if (isBlendBean(bean)) {
      phinEspresso.push(bean);
    } else if (isSingleOriginNonRobusta(bean)) {
      pouroverColdbrew.push(bean);
    } else {
      other.push(bean);
    }
  }

  return {
    phinEspresso: sortInStockFirst(phinEspresso),
    pouroverColdbrew: sortInStockFirst(pouroverColdbrew),
    other: sortInStockFirst(other),
  };
}
