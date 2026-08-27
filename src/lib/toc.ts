/**
 * Table-of-contents extraction for WordPress article bodies (see
 * NewsPost.bodyHtml in news-shared.ts). Pure string transform, no server-
 * only dependencies, so it's safe to import from both the server-side
 * fetch in news.ts and any client component that wants the shared
 * `TocItem` type.
 *
 * `buildTableOfContents()` walks the raw `content.rendered` HTML once,
 * gives every <h2>/<h3> a stable `id` (generated from its text, or reused
 * if the editor already set one), and returns both the patched HTML — so
 * the ids actually exist as jump targets when rendered via
 * dangerouslySetInnerHTML — and the ordered list of headings for the
 * "Mục lục" / "In this article" rail. Only h2/h3 are collected: those are
 * the two levels `prose-news` styles distinctly (see the article page's
 * `[&_h2]/[&_h3]` classes) — deeper headings are rare in these posts and
 * would clutter a short article's TOC.
 */

export type TocItem = {
  id: string;
  text: string;
  level: 2 | 3;
};

function decodeEntitiesLite(text: string): string {
  return text
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function stripTags(html: string): string {
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

/** Vietnamese-aware slug: strips diacritics (incl. đ/Đ, which NFD doesn't
 *  decompose on its own) before falling back to the usual ascii slugify. */
function slugify(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function buildTableOfContents(html: string): { html: string; items: TocItem[] } {
  const items: TocItem[] = [];
  const usedIds = new Map<string, number>();
  const headingPattern = /<h([23])\b([^>]*)>([\s\S]*?)<\/h\1>/gi;

  const patched = html.replace(headingPattern, (match, levelStr: string, attrs: string, inner: string) => {
    const level = Number(levelStr) as 2 | 3;
    const text = decodeEntitiesLite(stripTags(inner));
    if (!text) return match;

    const existingId = attrs.match(/\bid=["']([^"']+)["']/i)?.[1];
    let id = existingId;
    if (!id) {
      const base = slugify(text) || `section-${items.length + 1}`;
      const seen = usedIds.get(base) ?? 0;
      usedIds.set(base, seen + 1);
      id = seen === 0 ? base : `${base}-${seen + 1}`;
    }

    items.push({ id, text, level });
    if (existingId) return match;
    return `<h${level}${attrs} id="${id}">${inner}</h${level}>`;
  });

  return { html: patched, items };
}
