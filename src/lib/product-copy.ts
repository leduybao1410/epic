import type { Bean } from "./data";
import { t } from "../i18n/locales";
import type { Locale } from "../i18n/types";

/**
 * Per-locale overrides for a product's descriptive copy.
 *
 * The catalog itself is fetched live from WooCommerce (name, description,
 * short_description, attributes). Translated copy prefers WooCommerce
 * `_epic_product_copy_{locale}` metadata. Any remaining `products.<slug>`
 * locale JSON values are a compatibility fallback keyed by the same slug the
 * cart/WooCommerce already use. The current 17-product catalog copy has been
 * compared with WordPress and its migrated locale overrides removed:
 *
 *   products.<slug>.name         — optional localized display name
 *   products.<slug>.notes        — tasting notes (used by the grid + FAQ)
 *   products.<slug>.excerpt      — short summary, paragraphs joined by "\n\n"
 *   products.<slug>.description  — "About this coffee", paragraphs by "\n\n"
 *
 * Missing localized fields fall back to a remaining locale JSON value, then
 * to live WooCommerce values, so a new product with no translations still
 * renders rather than blank.
 */
export type LocalizedProductCopy = {
  name: string;
  notes: string;
  excerpt: string[];
  description: string[];
};

/** Splits a stored multi-paragraph string on blank lines into paragraphs. */
function toParagraphs(value: string): string[] {
  return value
    .split(/\n{2,}/)
    .map((part) => part.trim())
    .filter(Boolean);
}

type Translate = (key: string, fallback?: string) => string;

export function localizedProductCopy(
  bean: Bean,
  dict: unknown,
  tt?: Translate,
  locale?: Locale,
): LocalizedProductCopy {
  const tr: Translate = tt ?? ((key, fallback) => t(dict, key, fallback));
  const base = `products.${bean.slug}`;
  const stored = locale ? bean.productTranslations?.[locale] : undefined;
  const field = (key: keyof NonNullable<typeof stored>, fallback: string) => {
    const value = stored?.[key];
    return typeof value === "string" ? value : tr(`${base}.${key}`, fallback);
  };

  const excerptRaw = field("excerpt", "");
  const descriptionRaw = field("description", "");

  return {
    name: field("name", bean.name) || bean.name,
    notes: field("notes", bean.notes) || bean.notes,
    excerpt: excerptRaw ? toParagraphs(excerptRaw) : bean.excerpt,
    description: descriptionRaw ? toParagraphs(descriptionRaw) : bean.description,
  };
}
