/**
 * Result shaping for the header's site search (src/app/api/search).
 *
 * The shared ranking (src/lib/public-api/search-ranking.ts) orders every
 * document in one list. That is right for the public API, but a small
 * dropdown is a shopping aid: a keyword like "ca phe" or "robusta" also
 * appears in journal headlines, and news would otherwise fill every slot
 * before a single product surfaced. So the route queries each type
 * separately and this module stitches the buckets together: every type gets
 * a quota of the window first (coffee first, matching the dialog's group
 * order), then leftover slots go to whatever else matched.
 */
export const HEADER_TYPE_QUOTAS: Record<string, number> = { coffee: 5, news: 2, menu: 1 };

export function mergeHeaderResults<T extends { type: string }>(
  buckets: Array<{ type: string; results: T[] }>,
  limit: number,
): T[] {
  if (limit <= 0) return [];

  const selected: T[] = [];
  const overflow: T[] = [];

  for (const bucket of buckets) {
    const quota = HEADER_TYPE_QUOTAS[bucket.type] ?? 0;
    selected.push(...bucket.results.slice(0, quota));
    overflow.push(...bucket.results.slice(quota));
  }

  for (const item of overflow) {
    if (selected.length >= limit) break;
    selected.push(item);
  }

  return selected.slice(0, limit);
}
