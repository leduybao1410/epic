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

const HTML_TAG_RE = /<\/?[a-z][a-z0-9]*(?:\s[^<>]*?)?\/?>/gi;
const VIETNAMESE_DIACRITIC_RE =
  /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđÀÁẢÃẠĂẰẮẲẴẶÂẦẤẨẪẬÈÉẺẼẸÊỀẾỂỄỆÌÍỈĨỊÒÓỎÕỌÔỒỐỔỖỘƠỜỚỞỠỢÙÚỦŨỤƯỪỨỬỮỰỲÝỶỸỴĐ]/;

/** Decodes HTML entities (including numeric/hex and double-escaped sequences like `&amp;#8211;`). */
export function decodeHtmlEntities(text: string): string {
  let decoded = text;
  for (let pass = 0; pass < 2; pass++) {
    const next = decoded
      .replace(/&amp;/gi, "&")
      .replace(/&nbsp;/gi, " ")
      .replace(/&ndash;/gi, "–")
      .replace(/&mdash;/gi, "—")
      .replace(/&hellip;/gi, "…")
      .replace(/&lsquo;/gi, "‘")
      .replace(/&rsquo;/gi, "’")
      .replace(/&ldquo;/gi, "“")
      .replace(/&rdquo;/gi, "”")
      .replace(/&quot;/gi, '"')
      .replace(/&#0?39;|&apos;/gi, "'")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&#(\d+);/g, (match, code: string) => {
        const cp = Number(code);
        return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : match;
      })
      .replace(/&#x([0-9a-f]+);/gi, (match, hex: string) => {
        const cp = Number.parseInt(hex, 16);
        return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : match;
      });
    if (next === decoded) break;
    decoded = next;
  }
  return decoded;
}

/**
 * Converts HTML or plain multi-paragraph copy (including double-escaped
 * `<p>` / `&lt;p&gt;` fragments from WordPress meta) into clean plain paragraphs.
 */
export function htmlToParagraphs(html: string | undefined): string[] {
  if (!html) return [];
  const decoded = decodeHtmlEntities(html);
  const withBreaks = decoded
    .replace(/<\/(p|div|li|h[1-6])>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(HTML_TAG_RE, "");
  return decodeHtmlEntities(withBreaks)
    .split(/\n+/)
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .filter(Boolean);
}

/** Strips HTML tags and decodes entities into a single plain-text line. */
export function stripHtmlToText(value: string): string {
  return htmlToParagraphs(value).join(" ");
}

/**
 * Cleans bilingual WooCommerce tag labels of the form `"English (Vietnamese)"`
 * (e.g. `"Single Origin (Nguyên Chất)"`, `"Washed (Sơ chế ướt)"`,
 * `"Vietnam (Việt Nam)"`): non-`vi` locales keep the primary label, `vi` keeps
 * the Vietnamese name inside parentheses, and non-Vietnamese parentheticals
 * (e.g. `"Cocoa (70%)"`) are left untouched.
 */
export function localizeBilingualTag(tag: string, locale?: Locale): string {
  const trimmed = tag.trim();
  const match = trimmed.match(/^(.+?)\s*\(([^()]+)\)$/);
  if (!match) return trimmed;
  const primary = match[1].trim();
  const parenthetical = match[2].trim();
  if (!primary || !parenthetical) return trimmed;
  if (!VIETNAMESE_DIACRITIC_RE.test(parenthetical)) return trimmed;
  return locale === "vi" ? parenthetical : primary;
}

/** Localizes a comma-separated list of tasting/product tags and deduplicates case-insensitively. */
export function localizeBilingualNotes(notes: string, locale?: Locale): string {
  if (!notes) return "";
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const part of notes.split(",")) {
    const label = localizeBilingualTag(part, locale);
    if (!label) continue;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(label);
  }
  return cleaned.join(", ");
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

  const nameRaw = field("name", bean.name) || bean.name;
  const notesRaw = field("notes", bean.notes) || bean.notes;
  const excerptRaw = field("excerpt", "");
  const descriptionRaw = field("description", "");

  return {
    name: stripHtmlToText(nameRaw) || bean.name,
    notes: localizeBilingualNotes(stripHtmlToText(notesRaw), locale),
    excerpt: excerptRaw ? htmlToParagraphs(excerptRaw) : bean.excerpt,
    description: descriptionRaw ? htmlToParagraphs(descriptionRaw) : bean.description,
  };
}
