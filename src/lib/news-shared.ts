import type { Locale } from "@/i18n/types";
import { getLocaleMeta } from "@/i18n/paths";
import type { TocItem } from "@/lib/toc";

/**
 * Client-safe exports shared between the server-only journal module
 * (src/lib/news.ts) and the client components that render posts. Anything
 * here must stay free of server-only dependencies so NewsCard/NewsGrid can
 * import it into the client bundle.
 */

export type NewsCategory =
  | "roastery-update"
  | "bean-release"
  | "event"
  | "press"
  | "coffee-origin"
  | "retail"
  | "b2b-roasting"
  | "oem-packaging"
  | "cafe-setup"
  | "barista-training"
  | "equipment";

/** Stable filter order — mirrors `coffeeFilters` in data.ts (an "All" chip
 *  first, then every category in a fixed, deliberate order rather than
 *  whatever order posts happen to be declared in). */
export const newsCategories: ("All" | NewsCategory)[] = [
  "All",
  "roastery-update",
  "bean-release",
  "coffee-origin",
  "event",
  "press",
  "retail",
  "b2b-roasting",
  "oem-packaging",
  "cafe-setup",
  "barista-training",
  "equipment",
];

export type NewsPost = {
  /** The canonical, locale-invariant route slug — e.g. /en/news/{slug} and
   *  /vi/news/{slug} both resolve to the same post, same as /coffee/{slug}. */
  slug: string;
  category: NewsCategory;
  /** ISO date (YYYY-MM-DD) — the post's publish date. Posts are always read
   *  back out sorted newest-first by this field. */
  date: string;
  /** ISO date (YYYY-MM-DD) — the resolved-locale post's last-modified date
   *  from WordPress (`modified`), used as the Article JSON-LD's
   *  `dateModified` so the freshness signal reflects a real edit rather than
   *  always mirroring `date`. Falls back to `date` if WordPress ever omits
   *  the field. */
  modified: string;
  /** Already resolved for the requested locale — see `resolveContent()`
   *  below. No further i18n lookup needed at the call site. */
  title: string;
  excerpt: string;
  /** Raw HTML from WordPress (`content.rendered`), meant to be rendered with
   *  `dangerouslySetInnerHTML` — this is trusted CMS content from our own
   *  WordPress install, not arbitrary user input. */
  bodyHtml: string;
  /** Headings (h2/h3) pulled out of `bodyHtml` for the article page's
   *  "Mục lục" / "In this article" rail — see `buildTableOfContents()` in
   *  src/lib/toc.ts, which also stamps matching `id`s onto `bodyHtml`
   *  itself so these entries are real jump targets. Empty for posts with
   *  no h2/h3 headings. */
  toc: TocItem[];
  /** First `<img>` found in the post's content, if any — WordPress posts
   *  here don't use the featured-image field, they embed a hero image
   *  directly in the content instead. `undefined` falls back to the
   *  bracketed placeholder box the components already render. */
  imageUrl?: string;
  /** WordPress post-tag slugs (the `post_tag` taxonomy, not WooCommerce
   *  product tags) — used by `getRelatedPosts()` in news.ts to find other
   *  posts that share a topic, on top of matching category. Not rendered
   *  anywhere as visible chips today. */
  tags: string[];
  /** Every locale this topic actually has journal content for — the
   *  Vietnamese master plus each `{slug}-{locale}` sibling that exists in
   *  WordPress (see the module comment in src/lib/news.ts). A locale missing
   *  from this list is rendered the master's content as a fallback and must
   *  NOT be advertised as a translation in hreflang/canonical/sitemap, or
   *  search engines see a same-URL duplicate of the source language. */
  availableLocales: Locale[];
  /** True when this NewsPost was resolved to the master because the requested
   *  locale has no `{slug}-{locale}` sibling. The page still renders (so the
   *  URL keeps working and the language switcher can link to it), but its
   *  metadata noindexes it and points the canonical at `sourceLocale`. */
  fallback: boolean;
  /** Locale of the master post's own content — Vietnamese for every journal
   *  topic today (see MASTER_LOCALE in src/lib/news.ts). The canonical target
   *  for a fallback page. */
  sourceLocale: Locale;
  /** "Linked Coffee" set by an editor on this post via the WordPress post
   *  editor's meta box (see the epic-news-product-link plugin) — feeds the
   *  article page's related-coffee sidebar. Undefined when the editor
   *  hasn't set any of the three fields; when present, each part is still
   *  independently optional except `tagSlugs`, which is just `[]` if unset.
   *  See `getRelatedProductsForPost()` in src/lib/products.ts for how this
   *  is resolved into actual beans. */
  linkedProduct?: {
    productId?: number;
    categoryId?: number;
    tagSlugs: string[];
  };
};

/** Locale-aware "Aug 15, 2026" / "15 Th8, 2026" date formatting for a post's
 *  ISO `date` field. */
export function formatPostDate(dateIso: string, locale: Locale): string {
  const date = new Date(`${dateIso}T00:00:00`);
  return new Intl.DateTimeFormat(getLocaleMeta(locale).intlTag, {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(date);
}
