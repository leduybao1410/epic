import "server-only";
import { observedFetch } from "@/lib/wordpress-traffic";
import { cache } from "react";
import type { Locale } from "@/i18n/types";
import { SUPPORTED_LOCALES } from "@/i18n/paths";
import { buildTableOfContents } from "@/lib/toc";
import { fetchAllWordPressPages } from "@/lib/wp-pagination";
import {
  formatPostDate,
  newsCategories,
  type NewsCategory,
  type NewsPost,
} from "@/lib/news-shared";

export type { NewsCategory, NewsPost };
export { formatPostDate, newsCategories };

/**
 * Live journal content — fetched from the same WordPress install that runs
 * WooCommerce (see src/lib/products.ts for the product-catalog equivalent).
 * WordPress has no built-in multi-language post support (no WPML/Polylang
 * installed), so multilingual topics are modeled as sibling posts sharing
 * one base slug:
 *   - `{slug}`         — the canonical/default post (any language)
 *   - `{slug}-{lang}`  — optional per-locale override, one per supported
 *                        locale code (e.g. `{slug}-en`, `{slug}-ja`)
 * `resolveContent()` picks whichever sibling matches the requested locale,
 * falling back to the canonical post when no override exists for that
 * locale. A post whose own slug happens to end in a locale suffix but has no
 * matching base-slug post is left alone and treated as its own standalone
 * topic (see `partitionPosts()`).
 *
 * Only posts in a category this site recognizes (see CATEGORY_MAP) are
 * shown — anything left "Uncategorized" in wp-admin (e.g. WordPress's
 * default "Hello world!" post) is silently excluded from the journal.
 */

const WP_BASE = (process.env.WC_URL ?? "").replace(/\/$/, "");

/** The language the journal is written in first: every `{slug}` master post's
 *  own content is Vietnamese, and `{slug}-{locale}` siblings are translations
 *  of it. Used as the canonical target for a locale that has no translation
 *  (see `availableLocales`/`fallback` on NewsPost). */
const MASTER_LOCALE: Locale = "vi";

/**
 * Maps WordPress category slugs to storefront journal filters. Every canonical
 * pipeline slug from `wordpress-rust` (`JOURNAL_CATEGORIES`, 11 entries) is
 * accepted directly, alongside the legacy Vietnamese aliases existing posts
 * still carry. Keep both sets in sync with `crates/epic-seo/src/lib.rs`.
 */
export const CATEGORY_MAP: Record<string, NewsCategory> = {
  // Canonical pipeline slugs (11) — see Rust JOURNAL_CATEGORIES.
  "roastery-update": "roastery-update",
  "bean-release": "bean-release",
  event: "event",
  press: "press",
  "coffee-origin": "coffee-origin",
  retail: "retail",
  "b2b-roasting": "b2b-roasting",
  "oem-packaging": "oem-packaging",
  "cafe-setup": "cafe-setup",
  "barista-training": "barista-training",
  equipment: "equipment",
  // Legacy Vietnamese aliases kept for existing posts.
  "ca-phe-vung-trong": "coffee-origin",
  "ban-le-ca-phe": "retail",
  "rang-ca-phe-b2b": "b2b-roasting",
  "dong-goi-oem": "oem-packaging",
  "setup-quan-ca-phe": "cafe-setup",
  "dao-tao-pha-che": "barista-training",
  "may-moc-sua-chua": "equipment",
};

/** First recognized category slug wins; wholly unknown categories return undefined. */
export function resolveNewsCategory(
  categorySlugs: Array<string | null | undefined>,
): NewsCategory | undefined {
  for (const slug of categorySlugs) {
    const normalized = slug?.trim();
    if (!normalized) continue;
    const category = CATEGORY_MAP[normalized];
    if (category) return category;
  }
  return undefined;
}

export class NewsUnavailableError extends Error {}

function requireConfig(): string {
  if (!WP_BASE) {
    throw new NewsUnavailableError(
      "WC_URL must be set (see .env.example) — the journal reads from the same WordPress install as the product catalog.",
    );
  }
  return WP_BASE;
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_match, code: string) => String.fromCharCode(Number(code)));
}

/** Plain-text summary for card excerpts — strips tags, decodes entities,
 *  collapses whitespace. WordPress auto-generates an excerpt from the body
 *  when the editor doesn't set one, so this always has *something*. */
function htmlToText(html: string | undefined): string {
  if (!html) return "";
  const stripped = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  return decodeHtmlEntities(stripped);
}

function firstImageSrc(html: string | undefined): string | undefined {
  const match = html?.match(/<img[^>]+src="([^"]+)"/i);
  return match?.[1];
}

type WpCategory = { id: number; slug: string };
type WpTag = { id: number; slug: string };

/** The three "Linked Coffee" fields an editor can set on a post via the
 *  epic-news-product-link WordPress plugin's meta box — see that plugin's
 *  includes/class-meta-box.php. Registered there with `show_in_rest`, so
 *  they land in `meta` on every post the REST API returns; a post where the
 *  editor hasn't touched the meta box has all three at their zero/empty
 *  defaults (0, 0, []), not missing keys. */
type WpPostMeta = {
  epic_linked_product_id?: number;
  epic_linked_product_category?: number;
  epic_linked_product_tags?: string[];
};

type WpPost = {
  id: number;
  slug: string;
  date: string; // e.g. "2026-08-21T08:32:48" (site local time, no timezone suffix)
  modified: string; // same format as `date`; WordPress's real last-edited timestamp
  categories: number[];
  tags: number[];
  meta?: WpPostMeta;
  title: { rendered: string };
  excerpt: { rendered: string };
  content: { rendered: string };
};

async function fetchJson<T>(path: string): Promise<T> {
  const base = requireConfig();
  // Cached in Next's Data Cache for 60s instead of a live `no-store` read:
  // the journal is read-mostly, and a fresh publish showing up within a
  // minute is fine — whereas fetching WordPress on every request was part of
  // what pinned homepage TTFB at 2–4s (see PAGESPEED_PLAN.md). Tagged so a
  // future WP webhook can bust it on publish with revalidateTag("news").
  const res = await observedFetch(`${base}${path}`, { next: { revalidate: 60, tags: ["news"] } });
  if (!res.ok) {
    throw new NewsUnavailableError(`WordPress request failed (HTTP ${res.status}) for ${path}`);
  }
  return (await res.json()) as T;
}

async function fetchPaginatedJson<T>(path: string): Promise<T[]> {
  const base = requireConfig();
  return fetchAllWordPressPages(async (page) => {
    const url = new URL(path, base);
    url.searchParams.set("page", String(page));
    const res = await observedFetch(url, { next: { revalidate: 60, tags: ["news"] } });
    if (!res.ok) {
      throw new NewsUnavailableError(
        `WordPress request failed (HTTP ${res.status}) for ${url.pathname}${url.search}`,
      );
    }

    const totalPagesHeader = res.headers.get("X-WP-TotalPages");
    const totalPages = totalPagesHeader === null ? Number.NaN : Number(totalPagesHeader);
    const items = (await res.json()) as T;
    if (!Array.isArray(items)) {
      throw new NewsUnavailableError(`WordPress returned a non-list collection for ${url.pathname}`);
    }

    return { items: items as T[], totalPages };
  });
}

type Topic = {
  slug: string;
  date: string;
  category: NewsCategory;
  master: WpPost;
  /** Per-locale overrides, keyed by locale code, when a `{slug}-{locale}`
   *  sibling exists. A missing locale falls back to `master`. */
  variants: Partial<Record<Locale, WpPost>>;
  /** Locales with real content for this topic — the Vietnamese master plus
   *  every locale that has a `{slug}-{locale}` sibling, in SUPPORTED_LOCALES
   *  order. Drives hreflang/canonical/sitemap so an untranslated locale is
   *  never advertised as a translation. */
  availableLocales: Locale[];
  /** WordPress post-tag slugs off the master post — see NewsPost.tags. The
   *  per-locale siblings aren't consulted here; a topic's tags are a
   *  property of the topic, not the per-locale content. */
  tagSlugs: string[];
  /** Resolved from the master post's `meta` (see WpPostMeta above) —
   *  undefined when the editor set none of the three "Linked Coffee"
   *  fields, so downstream code can tell "nothing linked" apart from
   *  "linked with all-empty values". */
  linkedProduct?: NewsPost["linkedProduct"];
};

/** Groups raw WP posts into topics, pairing up `{slug}-en`/`{slug}-vi`
 *  language variants with their `{slug}` base post. See the module doc
 *  comment above for the convention. */
function partitionPosts(raw: WpPost[], categoryById: Map<number, string>, tagById: Map<number, string>): Topic[] {
  const bySlug = new Map(raw.map((p) => [p.slug, p] as const));
  const localeSuffixes = SUPPORTED_LOCALES.map((locale) => `-${locale}`);
  const isVariantOf = (slug: string) =>
    localeSuffixes.some((suffix) => slug.endsWith(suffix) && bySlug.has(slug.slice(0, -suffix.length)));
  const variantSlugs = new Set(raw.filter((p) => isVariantOf(p.slug)).map((p) => p.slug));

  const topics: Topic[] = [];
  for (const post of raw) {
    if (variantSlugs.has(post.slug)) continue; // handled as a sibling below
    const category = resolveNewsCategory(
      (post.categories ?? []).map((id) => categoryById.get(id)),
    );
    if (!category) continue; // uncategorized / unrecognized categories — not part of the journal

    const variants: Partial<Record<Locale, WpPost>> = {};
    for (const locale of SUPPORTED_LOCALES) {
      const sibling = bySlug.get(`${post.slug}-${locale}`);
      if (sibling && variantSlugs.has(sibling.slug)) variants[locale] = sibling;
    }
    const availableLocales = SUPPORTED_LOCALES.filter(
      (locale) => locale === MASTER_LOCALE || Boolean(variants[locale]),
    );

    const tagSlugs = (post.tags ?? [])
      .map((id) => tagById.get(id))
      .filter((slug): slug is string => Boolean(slug));

    const meta = post.meta ?? {};
    const linkedProduct = {
      productId: meta.epic_linked_product_id || undefined,
      categoryId: meta.epic_linked_product_category || undefined,
      tagSlugs: meta.epic_linked_product_tags ?? [],
    };
    const hasLinkedProduct =
      Boolean(linkedProduct.productId) || Boolean(linkedProduct.categoryId) || linkedProduct.tagSlugs.length > 0;

    topics.push({
      slug: post.slug,
      date: post.date.slice(0, 10),
      category,
      master: post,
      variants,
      availableLocales,
      tagSlugs,
      linkedProduct: hasLinkedProduct ? linkedProduct : undefined,
    });
  }
  return topics.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

function resolveContent(topic: Topic, locale: Locale): NewsPost {
  const source = topic.variants[locale] ?? topic.master;
  const { html: bodyHtml, items: toc } = buildTableOfContents(source.content.rendered);
  return {
    slug: topic.slug,
    category: topic.category,
    date: topic.date,
    modified: (source.modified || source.date).slice(0, 10),
    title: decodeHtmlEntities(htmlToText(source.title.rendered)),
    excerpt: htmlToText(source.excerpt.rendered),
    bodyHtml,
    toc,
    imageUrl: firstImageSrc(bodyHtml),
    tags: topic.tagSlugs,
    availableLocales: topic.availableLocales,
    fallback: !topic.availableLocales.includes(locale),
    sourceLocale: MASTER_LOCALE,
    linkedProduct: topic.linkedProduct,
  };
}

/** Fetches + partitions every journal post, memoized per-REQUEST via React's
 *  `cache()` — deliberately NOT a module-level promise. A module-level cache
 *  survives between requests on a warm serverless instance, so a post (or a
 *  `{slug}-{locale}` translation sibling) published after the instance warmed
 *  would never show until that instance recycled. The underlying fetch now
 *  uses Next's Data Cache with a 60s revalidate (see `fetchJson`), so a
 *  publish surfaces within a minute without hitting WordPress every request. */
const getTopics = cache(async (): Promise<Topic[]> => {
  const [posts, categories, tags] = await Promise.all([
    // Keep individual pages small enough for the Next.js Data Cache.
    fetchPaginatedJson<WpPost>("/wp-json/wp/v2/posts?per_page=25&status=publish&orderby=date&order=desc&_fields=id,slug,date,modified,categories,tags,meta,title.rendered,excerpt.rendered,content.rendered"),
    fetchJson<WpCategory[]>("/wp-json/wp/v2/categories?per_page=100"),
    fetchJson<WpTag[]>("/wp-json/wp/v2/tags?per_page=100"),
  ]);
  const categoryById = new Map(categories.map((c) => [c.id, c.slug] as const));
  const tagById = new Map(tags.map((t) => [t.id, t.slug] as const));
  return partitionPosts(posts, categoryById, tagById);
});

/** The single latest post — used for the news page's featured banner. */
export async function getFeaturedPost(locale: Locale): Promise<NewsPost | null> {
  const topics = await getTopics();
  return topics[0] ? resolveContent(topics[0], locale) : null;
}

/** The `n` most recent posts. Pass `excludeSlug` to skip one post (e.g. the
 *  featured post, so the grid below the banner doesn't repeat it). */
export async function getRecentPosts(locale: Locale, n: number, excludeSlug?: string): Promise<NewsPost[]> {
  const topics = await getTopics();
  return topics
    .filter((t) => t.slug !== excludeSlug)
    .slice(0, n)
    .map((t) => resolveContent(t, locale));
}

/** Every post except one, newest first — powers the news page's filterable
 *  grid (everything other than the featured banner post). */
export async function getOtherPosts(locale: Locale, excludeSlug: string): Promise<NewsPost[]> {
  const topics = await getTopics();
  return topics.filter((t) => t.slug !== excludeSlug).map((t) => resolveContent(t, locale));
}

/** Every published post for a locale, newest first — used by the catalog
 *  index (/catalog.json) to list journal titles and summaries so an agent can
 *  tell what each article is about without fetching all of them. Same topic
 *  set the sitemap enumerates via getAllPostSlugs(). */
export async function getAllPosts(locale: Locale): Promise<NewsPost[]> {
  const topics = await getTopics();
  return topics.map((t) => resolveContent(t, locale));
}

export async function getPostBySlug(locale: Locale, slug: string): Promise<NewsPost | null> {
  const topics = await getTopics();
  const topic = topics.find((t) => t.slug === slug);
  return topic ? resolveContent(topic, locale) : null;
}

/** Up to `n` other posts related to `post` — ranked by same category (worth
 *  2 points) plus one point per shared post-tag, ties broken by most
 *  recent, never including `post` itself. Scoring runs against the cheap
 *  topic-level fields (category/tagSlugs) so only the final `n` picks pay
 *  the cost of resolveContent(); with today's post tags mostly unused this
 *  behaves like the old same-category-then-recency order, but it starts
 *  rewarding shared tags the moment editors tag posts in wp-admin. */
export async function getRelatedPosts(locale: Locale, post: NewsPost, n = 3): Promise<NewsPost[]> {
  const topics = await getTopics();
  const currentTags = new Set(post.tags);

  const ranked = topics
    .filter((t) => t.slug !== post.slug)
    .map((t) => {
      const sharedTags = t.tagSlugs.filter((slug) => currentTags.has(slug)).length;
      const score = (t.category === post.category ? 2 : 0) + sharedTags;
      return { topic: t, score };
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.topic.date < b.topic.date ? 1 : a.topic.date > b.topic.date ? -1 : 0;
    });

  return ranked.slice(0, n).map(({ topic }) => resolveContent(topic, locale));
}

/** Every published journal slug plus the locales and real modification dates
 *  it exists in — used by the sitemap. */
export async function getAllPostSlugs(): Promise<
  { slug: string; locales: { locale: Locale; modified: string }[] }[]
> {
  const topics = await getTopics();
  return topics.map((topic) => ({
    slug: topic.slug,
    locales: topic.availableLocales.map((locale) => {
      const source = topic.variants[locale] ?? topic.master;
      return {
        locale,
        modified: (source.modified || source.date).slice(0, 10),
      };
    }),
  }));
}
