import type { Locale } from "@/i18n/types";

/**
 * Canonical EPIC journal URL contract shared by the storefront and the Rust
 * SEO journal publisher. WordPress stores the Vietnamese master at `{slug}`
 * and per-locale siblings at `{slug}-{locale}`; the public storefront route
 * is locale-invariant and always uses the base slug under the locale prefix,
 * e.g. `/en/news/{base-slug}` resolves the `{base-slug}-en` WordPress post.
 */
export const JOURNAL_LOCALES: Locale[] = ["vi", "en", "ru", "hi", "zh", "ko", "ja"];
export const JOURNAL_MASTER_LOCALE: Locale = "vi";

export function journalLocaleSlug(baseSlug: string, locale: Locale): string {
  return locale === JOURNAL_MASTER_LOCALE ? baseSlug : `${baseSlug}-${locale}`;
}

export function journalStorefrontPath(baseSlug: string, locale: Locale): string {
  return `/${locale}/news/${baseSlug}`;
}

export function splitJournalWordpressSlug(wordpressSlug: string): { baseSlug: string; locale: Locale; hasLocaleSuffix: boolean } {
  for (const locale of [...JOURNAL_LOCALES].reverse()) {
    const suffix = `-${locale}`;
    if (wordpressSlug.endsWith(suffix) && wordpressSlug.length > suffix.length) {
      return { baseSlug: wordpressSlug.slice(0, -suffix.length), locale, hasLocaleSuffix: true };
    }
  }
  return { baseSlug: wordpressSlug, locale: JOURNAL_MASTER_LOCALE, hasLocaleSuffix: false };
}
