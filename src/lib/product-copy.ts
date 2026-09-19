import type { Bean } from "@/lib/data";
import { t } from "@/i18n/locales";

/**
 * Per-locale overrides for a product's descriptive copy.
 *
 * The catalog itself is fetched live from WooCommerce (name, description,
 * short_description, attributes) and is written in Vietnamese, so product
 * pages would otherwise render Vietnamese prose in every language. The
 * translated copy lives in `src/locales/*.json` under `products.<slug>`, keyed
 * by the same slug the cart/WooCommerce already use:
 *
 *   products.<slug>.name         — optional localized display name
 *   products.<slug>.notes        — tasting notes (used by the grid + FAQ)
 *   products.<slug>.excerpt      — short summary, paragraphs joined by "\n\n"
 *   products.<slug>.description  — "About this coffee", paragraphs by "\n\n"
 *
 * Every field falls back to the live WooCommerce value, so a new product with
 * no translations yet still renders (in Vietnamese) rather than blank.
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
): LocalizedProductCopy {
  const tr: Translate = tt ?? ((key, fallback) => t(dict, key, fallback));
  const base = `products.${bean.slug}`;

  const excerptRaw = tr(`${base}.excerpt`, "");
  const descriptionRaw = tr(`${base}.description`, "");

  return {
    name: tr(`${base}.name`, bean.name) || bean.name,
    notes: tr(`${base}.notes`, bean.notes) || bean.notes,
    excerpt: excerptRaw ? toParagraphs(excerptRaw) : bean.excerpt,
    description: descriptionRaw ? toParagraphs(descriptionRaw) : bean.description,
  };
}
