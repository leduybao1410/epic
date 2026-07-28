import en from "@/locales/en.json";
import vi from "@/locales/vi.json";
import type { Locale } from "@/i18n/types";
import { DEFAULT_LOCALE, isSupportedLocale } from "@/i18n/paths";

const translations: Record<Locale, typeof en> = { en, vi };

export function getTranslations(locale: Locale): typeof en {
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
