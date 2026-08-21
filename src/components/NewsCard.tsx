"use client";

import Link from "next/link";
import type { NewsPost } from "@/lib/news-shared";
import { formatPostDate } from "@/lib/news-shared";
import { useI18n } from "@/i18n/use-locale";
import { useLocalizedPath } from "@/hooks/useLocalizedPath";

/**
 * Shared post card — used on the homepage's "Latest from the journal" row,
 * the /news grid, and the post detail page's "More from the journal" row.
 * Mirrors BeanCard/HomeProductCard's visual pattern (rounded-2xl image
 * area, a neutral pill badge, mono eyebrow, display-font title) so the
 * journal reads as the same card family as the shop. `post` arrives already
 * resolved for the current locale by src/lib/news.ts, so `title`/`excerpt`
 * are used directly — the `t()` calls below only exist as a safety-net
 * fallback (they'll never find a match for a real CMS slug, so they always
 * fall through to `post.title`/`post.excerpt`).
 */
export function NewsCard({ post }: { post: NewsPost }) {
  const { t, locale } = useI18n();
  const localizedPath = useLocalizedPath();

  return (
    <Link href={localizedPath(`/news/${post.slug}`)} className="group block">
      <div className="relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-2xl bg-alt font-mono text-[12px] text-muted">
        {post.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- external CMS-hosted photo, not part of the local asset pipeline
          <img
            src={post.imageUrl}
            alt={t(`news.posts.${post.slug}.title`, post.title)}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <span>[ photo — {t(`news.posts.${post.slug}.title`, post.title)} ]</span>
        )}
        <span className="absolute top-3 left-3 rounded-full border border-kraft/60 bg-kraft/90 px-[9px] py-1 text-[10px] tracking-[0.1em] text-ink uppercase backdrop-blur-sm">
          {t(`news.filters.${post.category}`)}
        </span>
      </div>
      <div className="mt-4 font-mono text-[11px] tracking-[0.12em] text-orange-dark">
        {formatPostDate(post.date, locale)}
      </div>
      <div className="mt-1 mb-1.5 font-display text-[24px] leading-[1.15] transition-colors group-hover:text-orange">
        {t(`news.posts.${post.slug}.title`, post.title)}
      </div>
      <div className="mb-3 min-h-[42px] text-[14px] leading-[1.5] text-body-muted">
        {t(`news.posts.${post.slug}.excerpt`, post.excerpt)}
      </div>
      <div className="border-t border-border pt-3 font-mono text-[12px] tracking-[0.06em] text-orange uppercase">
        {t("news.readMore", "Read more →")}
      </div>
    </Link>
  );
}
