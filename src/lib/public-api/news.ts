import "server-only";
import type { Locale } from "@/i18n/types";
import { getTranslations, t } from "@/i18n/locales";
import { localizePath } from "@/i18n/paths";
import { SITE_URL } from "@/lib/seo";
import { getAllPosts, getPostBySlug, NewsUnavailableError, type NewsPost } from "@/lib/news";
import type { TocItem } from "@/lib/toc";
import { PublicApiError } from "@/lib/public-api/core";

/**
 * Public (bot-facing) projection of the journal (src/lib/news.ts). The
 * article HTML is trusted CMS output from our own WordPress install — the
 * same string the article page renders — so exposing it is no more than the
 * site already serves; the projection just adds a stable JSON shape and
 * per-locale URLs.
 */

export type PublicNews = {
  slug: string;
  title: string;
  excerpt: string;
  category: string;
  categoryLabel: string;
  date: string;
  modified: string;
  image: string | null;
  url: string;
  /** Locales this article is actually translated into. `url` above is always
   *  the URL for the requested `lang`; a locale missing here serves the
   *  Vietnamese master as a noindexed fallback, so prefer building language
   *  links only from this list. */
  availableLocales: Locale[];
  tags: string[];
};

export type PublicNewsDetail = PublicNews & {
  /** Article HTML (WordPress `content.rendered`), same as the article page. */
  bodyHtml: string;
  /** H2/H3 headings from the body — mirrors the on-page table of contents. */
  toc: TocItem[];
};

export function toPublicNews(post: NewsPost, lang: Locale): PublicNews {
  const dict = getTranslations(lang);
  return {
    slug: post.slug,
    title: post.title,
    excerpt: post.excerpt,
    category: post.category,
    categoryLabel: t(dict, `news.filters.${post.category}`, post.category),
    date: post.date,
    modified: post.modified,
    image: post.imageUrl ?? null,
    url: `${SITE_URL}${localizePath(`/news/${post.slug}`, lang)}`,
    availableLocales: post.availableLocales,
    tags: post.tags,
  };
}

export function toPublicNewsDetail(post: NewsPost, lang: Locale): PublicNewsDetail {
  return { ...toPublicNews(post, lang), bodyHtml: post.bodyHtml, toc: post.toc };
}

export type NewsFilters = { q?: string; category?: string };

export function parseNewsFilters(url: URL): NewsFilters {
  const p = url.searchParams;
  return {
    q: p.get("q")?.trim() || undefined,
    category: p.get("category")?.trim() || undefined,
  };
}

/** Diacritic/space-insensitive fold, matching the coffee search behaviour. */
const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** Keyword match over title/summary/category plus exact category filter. */
export function filterNews(posts: NewsPost[], filters: NewsFilters): NewsPost[] {
  const term = filters.q ? fold(filters.q) : "";
  return posts.filter((post) => {
    if (filters.category && post.category !== filters.category) return false;
    if (term && !fold(`${post.title} ${post.excerpt} ${post.category}`).includes(term)) return false;
    return true;
  });
}

export class NewsApiUnavailableError extends PublicApiError {
  constructor() {
    super(
      503,
      "news_unavailable",
      "The journal is temporarily unavailable. Please try again shortly.",
    );
  }
}

/** Throws `NewsApiUnavailableError` when the journal is unreachable. */
export async function loadNews(lang: Locale): Promise<NewsPost[]> {
  try {
    return await getAllPosts(lang);
  } catch (err) {
    if (err instanceof NewsUnavailableError) throw new NewsApiUnavailableError();
    throw err;
  }
}

/** One post by slug, or `null` when it doesn't exist. */
export async function loadNewsPost(lang: Locale, slug: string): Promise<NewsPost | null> {
  if (!slug || slug.length > 200) {
    throw new PublicApiError(400, "invalid_slug", "A valid article slug is required.");
  }
  try {
    return await getPostBySlug(lang, slug);
  } catch (err) {
    if (err instanceof NewsUnavailableError) throw new NewsApiUnavailableError();
    throw err;
  }
}
