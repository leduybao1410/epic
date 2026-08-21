import "server-only";
import type { Locale } from "@/i18n/types";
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
 * installed), so bilingual topics are modeled as up to three sibling posts
 * sharing one base slug:
 *   - `{slug}`      — the canonical/default post (any language)
 *   - `{slug}-en`   — optional English-language override
 *   - `{slug}-vi`   — optional Vietnamese-language override
 * `resolveContent()` picks whichever sibling matches the requested locale,
 * falling back to the canonical post when no override exists for that
 * locale. A post whose own slug happens to end in "-en"/"-vi" but has no
 * matching base-slug post is left alone and treated as its own standalone
 * topic (see `partitionPosts()`).
 *
 * Only posts in a category this site recognizes (see CATEGORY_MAP) are
 * shown — anything left "Uncategorized" in wp-admin (e.g. WordPress's
 * default "Hello world!" post) is silently excluded from the journal.
 */

const WP_BASE = (process.env.WC_URL ?? "").replace(/\/$/, "");

const CATEGORY_MAP: Record<string, NewsCategory> = {
  "roastery-update": "roastery-update",
  "bean-release": "bean-release",
  event: "event",
  press: "press",
  "ca-phe-vung-trong": "coffee-origin",
};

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

type WpPost = {
  id: number;
  slug: string;
  date: string; // e.g. "2026-08-21T08:32:48" (site local time, no timezone suffix)
  categories: number[];
  title: { rendered: string };
  excerpt: { rendered: string };
  content: { rendered: string };
};

async function fetchJson<T>(path: string): Promise<T> {
  const base = requireConfig();
  const res = await fetch(`${base}${path}`, { cache: "no-store" });
  if (!res.ok) {
    throw new NewsUnavailableError(`WordPress request failed (HTTP ${res.status}) for ${path}`);
  }
  return (await res.json()) as T;
}

type Topic = {
  slug: string;
  date: string;
  category: NewsCategory;
  master: WpPost;
  en?: WpPost;
  vi?: WpPost;
};

/** Groups raw WP posts into topics, pairing up `{slug}-en`/`{slug}-vi`
 *  language variants with their `{slug}` base post. See the module doc
 *  comment above for the convention. */
function partitionPosts(raw: WpPost[], categoryById: Map<number, string>): Topic[] {
  const bySlug = new Map(raw.map((p) => [p.slug, p] as const));
  const isVariantOf = (slug: string, suffix: "-en" | "-vi") =>
    slug.endsWith(suffix) && bySlug.has(slug.slice(0, -suffix.length));
  const variantSlugs = new Set(
    raw.filter((p) => isVariantOf(p.slug, "-en") || isVariantOf(p.slug, "-vi")).map((p) => p.slug),
  );

  const topics: Topic[] = [];
  for (const post of raw) {
    if (variantSlugs.has(post.slug)) continue; // handled as a sibling below
    const primaryCategoryId = post.categories[0];
    const categorySlug = primaryCategoryId !== undefined ? categoryById.get(primaryCategoryId) : undefined;
    const category = categorySlug ? CATEGORY_MAP[categorySlug] : undefined;
    if (!category) continue; // uncategorized / unrecognized category — not part of the journal

    const en = bySlug.get(`${post.slug}-en`);
    const vi = bySlug.get(`${post.slug}-vi`);
    topics.push({
      slug: post.slug,
      date: post.date.slice(0, 10),
      category,
      master: post,
      en: en && variantSlugs.has(en.slug) ? en : undefined,
      vi: vi && variantSlugs.has(vi.slug) ? vi : undefined,
    });
  }
  return topics.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

function resolveContent(topic: Topic, locale: Locale): NewsPost {
  const source =
    locale === "en" ? (topic.en ?? topic.master) : locale === "vi" ? (topic.vi ?? topic.master) : topic.master;
  const bodyHtml = source.content.rendered;
  return {
    slug: topic.slug,
    category: topic.category,
    date: topic.date,
    title: decodeHtmlEntities(htmlToText(source.title.rendered)),
    excerpt: htmlToText(source.excerpt.rendered),
    bodyHtml,
    imageUrl: firstImageSrc(bodyHtml),
  };
}

let topicsCache: Promise<Topic[]> | null = null;

/** Fetches + partitions every journal post once per request cycle (Next.js
 *  dedupes identical `fetch()` calls within a render pass automatically,
 *  but the partitioning work itself is also memoized here since several
 *  page/helpers below all need the full topic list). */
function getTopics(): Promise<Topic[]> {
  if (!topicsCache) {
    topicsCache = (async () => {
      const [posts, categories] = await Promise.all([
        fetchJson<WpPost[]>("/wp-json/wp/v2/posts?per_page=100&status=publish&orderby=date&order=desc"),
        fetchJson<WpCategory[]>("/wp-json/wp/v2/categories?per_page=100"),
      ]);
      const categoryById = new Map(categories.map((c) => [c.id, c.slug] as const));
      return partitionPosts(posts, categoryById);
    })().catch((err) => {
      topicsCache = null; // don't cache a failed fetch — retry next call
      throw err;
    });
  }
  return topicsCache;
}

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

export async function getPostBySlug(locale: Locale, slug: string): Promise<NewsPost | null> {
  const topics = await getTopics();
  const topic = topics.find((t) => t.slug === slug);
  return topic ? resolveContent(topic, locale) : null;
}

/** Up to `n` other posts related to `post` — same category first, then most
 *  recent, never including `post` itself. */
export async function getRelatedPosts(locale: Locale, post: NewsPost, n = 3): Promise<NewsPost[]> {
  const topics = await getTopics();
  const others = topics.filter((t) => t.slug !== post.slug);
  const sameCategory = others.filter((t) => t.category === post.category);
  const rest = others.filter((t) => t.category !== post.category);
  return [...sameCategory, ...rest].slice(0, n).map((t) => resolveContent(t, locale));
}

/** Every published journal slug — used by the sitemap, one entry per topic
 *  regardless of locale (route slugs are locale-invariant). */
export async function getAllPostSlugs(): Promise<{ slug: string; date: string }[]> {
  const topics = await getTopics();
  return topics.map((t) => ({ slug: t.slug, date: t.date }));
}

