/**
 * Wrap WordPress journal tables in a keyboard-scrollable region.
 *
 * Journal body HTML is trusted CMS content rendered with
 * `dangerouslySetInnerHTML`. Some articles contain wide comparison tables
 * authored in WordPress; wrapping each table at render time keeps the native
 * `<table>` semantics intact while giving narrow screens an isolated
 * horizontal scroll container instead of forcing the whole article/page wide.
 * The WordPress post content itself is never rewritten.
 */
export const NEWS_TABLE_WRAP_CLASS = "news-table-scroll";

function escapeAttribute(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function wrapNewsTables(html: string, label: string): string {
  if (!html || !/<table\b/i.test(html)) return html;
  const safeLabel = escapeAttribute(label);
  return html.replace(
    /<table\b[\s\S]*?<\/table>/gi,
    (table) =>
      `<div class="${NEWS_TABLE_WRAP_CLASS}" role="region" aria-label="${safeLabel}" tabindex="0">${table}</div>`,
  );
}
