"use client";

import { useMemo, useState } from "react";
import { newsCategories, type NewsPost } from "@/lib/news-shared";
import { NewsCard } from "@/components/NewsCard";
import { useI18n } from "@/i18n/use-locale";

/**
 * Category filter pills + grid for the /news page — filtering happens
 * client-side against the posts already fetched server-side, no reload.
 * Pill styling mirrors the shop's primary filter row (`coffeeFilters` in
 * CoffeeShop.tsx) so the journal's filter reads as the same control.
 */
export function NewsGrid({ posts }: { posts: NewsPost[] }) {
  const [active, setActive] = useState<(typeof newsCategories)[number]>("All");
  const { t } = useI18n();

  const visiblePosts = useMemo(
    () => (active === "All" ? posts : posts.filter((p) => p.category === active)),
    [active, posts],
  );

  return (
    <div>
      <div className="flex flex-wrap gap-[10px]">
        {newsCategories.map((c) => {
          const isActive = active === c;
          return (
            <button
              key={c}
              type="button"
              onClick={() => setActive(c)}
              className={`cursor-pointer rounded-full border border-border-strong px-[18px] py-[9px] font-mono text-[12px] tracking-[0.06em] uppercase transition-colors ${
                isActive
                  ? "border-ink bg-ink text-kraft"
                  : "bg-transparent text-body hover:border-ink"
              }`}
            >
              {c === "All" ? t("news.filters.All") : t(`news.filters.${c}`)}
            </button>
          );
        })}
      </div>

      {visiblePosts.length === 0 ? (
        <p className="mt-12 text-[15px] text-body-muted">{t("news.empty", "No posts in this category yet.")}</p>
      ) : (
        <div className="mt-10 grid grid-cols-1 gap-x-7 gap-y-10 sm:grid-cols-2 md:grid-cols-3">
          {visiblePosts.map((p) => (
            <NewsCard key={p.slug} post={p} />
          ))}
        </div>
      )}
    </div>
  );
}
