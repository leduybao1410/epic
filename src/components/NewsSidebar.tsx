"use client";

import Link from "next/link";
import { ReliableImage } from "@/components/ReliableImage";
import { CmsImage } from "@/components/CmsImage";
import type { NewsPost } from "@/lib/news-shared";
import { formatPostDate } from "@/lib/news-shared";
import type { TocItem } from "@/lib/toc";
import type { Bean } from "@/lib/data";
import { useCart } from "@/components/CartContext";
import { useI18n } from "@/i18n/use-locale";
import { useLocalizedPath } from "@/hooks/useLocalizedPath";
import { ArticleTableOfContents } from "@/components/ArticleTableOfContents";
import { localizedProductCopy } from "@/lib/product-copy";

/**
 * Floating right-hand rail on the news article page — sticky on desktop,
 * stacked below the article body on smaller screens (see the grid in
 * news/[slug]/page.tsx, which only renders this when at least one of the
 * two lists below is non-empty). Two independent sections:
 *
 *  - Table of contents ("Mục lục"): the post's h2/h3 headings, extracted
 *    server-side by buildTableOfContents() in src/lib/news.ts and rendered
 *    by ArticleTableOfContents (its own client component — it needs an
 *    IntersectionObserver to highlight the active section on scroll).
 *  - Related posts: same category / shared post-tags, ranked by
 *    getRelatedPosts() in src/lib/news.ts.
 *  - Related coffee: driven by the post's editor-set "Linked Coffee" (see
 *    NewsPost.linkedProduct) via getRelatedProductsForPost() in
 *    src/lib/products.ts — the specific bean the post is about, coffees
 *    from its linked category/tags, or a featured-picks fallback.
 *
 * Kept as its own compact card family rather than reusing NewsCard/
 * HomeProductCard, which are sized for 3/4-column grids, not a ~320px rail.
 */
export function NewsSidebar({
  toc,
  relatedPosts,
  relatedProducts,
}: {
  toc: TocItem[];
  relatedPosts: NewsPost[];
  relatedProducts: Bean[];
}) {
  const { t, locale, translations } = useI18n();
  const localizedPath = useLocalizedPath();
  const { addToBag } = useCart();

  if (toc.length === 0 && relatedPosts.length === 0 && relatedProducts.length === 0) return null;

  return (
    <aside className="space-y-10 lg:sticky lg:top-24 lg:self-start">
      {toc.length > 0 && <ArticleTableOfContents items={toc} />}
      {relatedPosts.length > 0 && (
        <div className={toc.length > 0 ? "border-t border-border pt-8" : undefined}>
          <h2 className="mb-5 font-mono text-[12px] tracking-[0.12em] text-body-muted uppercase">
            {t("news.sidebar.relatedPosts", "Related posts")}
          </h2>
          <div className="space-y-6">
            {relatedPosts.map((post) => (
              <Link
                key={post.slug}
                href={localizedPath(`/news/${post.slug}`)}
                className="group flex gap-3"
              >
                <div className="relative aspect-[4/3] w-[92px] shrink-0 overflow-hidden rounded-xl bg-alt font-mono text-[9px] text-muted">
                  {post.imageUrl ? (
                    <CmsImage
                      src={post.imageUrl}
                      alt={t(`news.posts.${post.slug}.title`, post.title)}
                      sizes="92px"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <span className="flex h-full items-center justify-center text-center">[ photo ]</span>
                  )}
                </div>
                <div className="min-w-0">
                  <div className="font-mono text-[10px] tracking-[0.08em] text-orange-dark">
                    {formatPostDate(post.date, locale)}
                  </div>
                  <div className="mt-0.5 line-clamp-2 font-display text-[16px] leading-[1.25] transition-colors group-hover:text-orange">
                    {t(`news.posts.${post.slug}.title`, post.title)}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}

      {relatedProducts.length > 0 && (
        <div className="border-t border-border pt-8">
          <h2 className="mb-5 font-mono text-[12px] tracking-[0.12em] text-body-muted uppercase">
            {t("news.sidebar.relatedProducts", "Related coffee")}
          </h2>
          <div className="space-y-5">
            {relatedProducts.map((bean) => {
              const copy = localizedProductCopy(bean, translations, t, locale);
              return (
                <div key={bean.slug} className="flex gap-3">
                <Link
                  href={localizedPath(`/coffee/${bean.slug}`)}
                  className={`group relative aspect-[4/5] w-[72px] shrink-0 overflow-hidden rounded-xl font-mono text-[9px] text-muted ${
                    bean.image ? "" : "bg-alt"
                  }`}
                  style={{ opacity: bean.inStock ? 1 : 0.5 }}
                >
                  {bean.image ? (
                    <ReliableImage
                      src={bean.image}
                      alt={copy.name}
                      fill
                      sizes="72px"
                      className="object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <span className="flex h-full items-center justify-center text-center">[ bag ]</span>
                  )}
                  {!bean.inStock && (
                    <span className="absolute top-1 right-1 rounded-full bg-ink px-1.5 py-1 text-[8px] leading-none tracking-[0.08em] text-kraft uppercase">
                      {t("coffee.outOfStock", "Out of stock")}
                    </span>
                  )}
                </Link>
                <div className="min-w-0 flex-1">
                  <Link
                    href={localizedPath(`/coffee/${bean.slug}`)}
                    className="block font-display text-[15px] leading-[1.2] transition-colors hover:text-orange"
                  >
                    {copy.name}
                  </Link>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <span className="font-mono text-[13px]">{bean.price}</span>
                    <button
                      type="button"
                      onClick={() => addToBag(bean)}
                      disabled={!bean.inStock}
                      className="cursor-pointer font-mono text-[11px] tracking-[0.06em] text-orange uppercase transition-colors hover:text-orange-dark disabled:cursor-not-allowed disabled:text-body-muted"
                    >
                      {bean.inStock ? t("coffee.addToBag", "Add to bag →") : t("coffee.outOfStock")}
                    </button>
                  </div>
                </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </aside>
  );
}
