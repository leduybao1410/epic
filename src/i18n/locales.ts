import en from "@/locales/en.json";
import vi from "@/locales/vi.json";
import ru from "@/locales/ru.json";
import hi from "@/locales/hi.json";
import zh from "@/locales/zh.json";
import ko from "@/locales/ko.json";
import ja from "@/locales/ja.json";
import type { Locale } from "@/i18n/types";
import { DEFAULT_LOCALE, isSupportedLocale } from "@/i18n/paths";

/** The English dictionary is the canonical shape every locale must match —
 *  it is also the safety net: any key a locale hasn't translated yet falls
 *  back to the English string rather than rendering the raw key path. */
export type Dictionary = typeof en;

/** Recursive-partial mirror of the English dictionary, so a locale file can
 *  ship before every string is translated without failing type-checking.
 *  Arrays (the FAQ item lists) are replaced wholesale, not merged. */
export type PartialDictionary = {
  [K in keyof Dictionary]?: Dictionary[K] extends string
    ? string
    : Dictionary[K] extends readonly unknown[]
      ? Dictionary[K]
      : Dictionary[K] extends object
        ? PartialDictionary2<Dictionary[K]>
        : Dictionary[K];
};

type PartialDictionary2<T> = {
  [K in keyof T]?: T[K] extends string
    ? string
    : T[K] extends readonly unknown[]
      ? T[K]
      : T[K] extends object
        ? PartialDictionary2<T[K]>
        : T[K];
};

const RAW: Record<Locale, PartialDictionary> = { en, vi, ru, hi, zh, ko, ja };

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Deep-merges a (possibly partial) locale dictionary over the English base.
 *  Objects merge key-by-key; strings and arrays replace wholesale. */
function deepMerge<T>(base: T, override: unknown): T {
  if (override === undefined || override === null) return base;
  if (Array.isArray(base) || Array.isArray(override)) return override as T;
  if (isPlainObject(base) && isPlainObject(override)) {
    const out: Record<string, unknown> = { ...base };
    for (const [key, value] of Object.entries(override)) {
      out[key] = key in out ? deepMerge((base as Record<string, unknown>)[key], value) : value;
    }
    return out as unknown as T;
  }
  return override as T;
}

/** Every locale resolved to a complete dictionary (English fallback applied),
 *  precomputed once at module load. */
const translations: Record<Locale, Dictionary> = Object.fromEntries(
  (Object.keys(RAW) as Locale[]).map((locale) => [locale, deepMerge<Dictionary>(en, RAW[locale])]),
) as Record<Locale, Dictionary>;

export function getTranslations(locale: Locale): Dictionary {
  return translations[isSupportedLocale(locale) ? locale : DEFAULT_LOCALE];
}

/** Server-component-friendly translation lookup — no React context needed. */
export function t(dict: unknown, key: string, fallback?: string): string {
  const keys = key.split(".");
  let value: unknown = dict;
  for (const k of keys) {
    value = value && typeof value === "object" ? (value as Record<string, unknown>)[k] : undefined;
  }
  return typeof value === "string" ? value : (fallback ?? key);
}
