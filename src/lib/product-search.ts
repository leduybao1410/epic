import type { Bean } from "./data";
import type { LocalizedProductCopy } from "./product-copy";
import { normalizeSearchText } from "./public-api/search-ranking";

/**
 * Client-side catalogue search for the /coffee grid.
 *
 * The whole live catalogue is already in the page's props (see
 * src/app/[lang]/coffee/page.tsx), so searching is a pure filter over data
 * that's on the client — no request, no debounce, no extra WooCommerce read.
 * The matching rules mirror the server-side ranking in
 * src/lib/public-api/search-ranking.ts (same accent folding, so "ca phe"
 * finds "Cà Phê") but stay deliberately simpler: every query token must
 * appear somewhere in the product's own text, and the catalogue's order is
 * preserved so the grid doesn't reshuffle on each keystroke.
 */

/** Long queries are clipped rather than rejected — a pasted paragraph should
 *  simply narrow things down, not break the field. */
const MAX_QUERY_LENGTH = 80;
const MAX_TOKENS = 10;

/** A single Latin character matches nearly every product ("a"), which reads
 *  as a bug rather than a search; CJK single characters are meaningful
 *  (茶, 豆), so they keep their one-character tokens. */
const CJK_PATTERN = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uac00-\ud7af]/;

/** Normalized, order-independent query tokens. An empty array means "no
 *  search" — either the field is blank or only punctuation/one-letter Latin
 *  noise was typed. */
export function tokenizeQuery(query: string): string[] {
  const normalized = normalizeSearchText(query.slice(0, MAX_QUERY_LENGTH));
  if (!normalized) return [];
  return normalized
    .split(" ")
    .filter((token) => token.length >= 2 || CJK_PATTERN.test(token))
    .slice(0, MAX_TOKENS);
}

/** Everything a visitor might reasonably type for one product, folded into a
 *  single normalized string. Both the localized copy and the raw WooCommerce
 *  values are included so an English product name stays findable while
 *  browsing in Vietnamese (and vice versa); `extraTerms` carries the
 *  translated tier label ("Single Origin", "Đặc trưng", …) which lives in
 *  the i18n dictionary rather than on the bean. */
export function buildBeanSearchText(
  bean: Bean,
  copy: Pick<LocalizedProductCopy, "name" | "notes">,
  extraTerms: string[] = [],
): string {
  return normalizeSearchText(
    [
      copy.name,
      copy.notes,
      bean.name,
      bean.notes,
      bean.origin,
      bean.slug,
      bean.tag,
      ...bean.variety,
      ...bean.country,
      ...bean.region,
      ...bean.process,
      ...bean.brewMethods,
      ...bean.elevation,
      ...extraTerms,
    ]
      .filter(Boolean)
      .join(" "),
  );
}

/** Every token must appear as a substring of the haystack, in any order and
 *  position — "robusta natural" and "natural robusta" behave the same, and
 *  partial words ("eth" → "ethiopia") still match. */
export function matchesSearchTokens(haystack: string, tokens: string[]): boolean {
  if (tokens.length === 0) return true;
  return tokens.every((token) => haystack.includes(token));
}

/** Convenience wrapper for callers that don't prebuild an index (tests,
 *  one-off checks). The grid builds one haystack per bean instead, so
 *  filtering cost stays flat while typing. */
export function beanMatchesQuery(
  bean: Bean,
  copy: Pick<LocalizedProductCopy, "name" | "notes">,
  query: string,
  extraTerms: string[] = [],
): boolean {
  return matchesSearchTokens(
    buildBeanSearchText(bean, copy, extraTerms),
    tokenizeQuery(query),
  );
}
