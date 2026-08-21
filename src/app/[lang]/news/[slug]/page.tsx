import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getPostBySlug, getRelatedPosts, formatPostDate } from "@/lib/news";
import { getTranslations, t } from "@/i18n/locales";
import { localizePath } from "@/i18n/paths";
import type { Locale } from "@/i18n/types";
import { NewsCard } from "@/components/NewsCard";
import { buildAlternates, buildOpenGraph, buildTwitter } from "@/lib/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: Locale; slug: string }>;
}): Promise<Metadata> {
  const { lang, slug } = await params;
  const pathname = `/news/${slug}`;
  const post = getPostBySlug(slug);
  const dict = getTranslations(lang);

  if (!post) {
    return {
      title: t(dict, "meta.news.title"),
      alternates: buildAlternates(pathname, lang),
    };
  }

  const title = t(dict, `news.posts.${post.slug}.title`, post.title);
  const description = t(dict, `news.posts.${post.slug}.excerpt`, post.excerpt);

  return {
    title,
    description,
    alternates: buildAlternates(pathname, lang),
    openGraph: buildOpenGraph({ title, description, pathname, lang }),
    twitter: buildTwitter({ title, description }),
  };
}

export default async function NewsPostPage({
  params,
}: {
  params: Promise<{ lang: Locale; slug: string }>;
}) {
  const { lang, slug } = await params;
  const post = getPostBySlug(slug);
  if (!post) notFound();

  const dict = getTranslations(lang);
  const tt = (key: string, fallback?: string) => t(dict, key, fallback);
  const path = (href: string) => localizePath(href, lang);

  const title = tt(`news.posts.${post.slug}.title`, post.title);
  const bodyParagraphs = post.body.map((paragraph, i) =>
    tt(`news.posts.${post.slug}.body.${i}`, paragraph),
  );
  const related = getRelatedPosts(post, 3);

  return (
    <div>
      {/* Back link */}
      <div className="px-14 pt-8">
        <Link
          href={path("/news")}
          className="inline-flex items-center gap-2 font-mono text-[12px] tracking-[0.06em] text-body-muted uppercase transition-colors hover:text-orange"
        >
          ← {tt("news.backToNews", "Back to news")}
        </Link>
      </div>

      {/* Header */}
      <div className="px-14 pt-6 pb-10">
        <div className="flex items-center gap-3">
          <span className="w-fit rounded-full border border-border-strong px-[10px] py-1 font-mono text-[10px] tracking-[0.1em] text-body uppercase">
            {tt(`news.filters.${post.category}`)}
          </span>
          <span className="font-mono text-[12px] tracking-[0.08em] text-orange-dark">
            {formatPostDate(post.date, lang)}
          </span>
        </div>
        <h1 className="mt-4 max-w-[820px] font-display text-[46px] leading-[1.1] font-normal">
          {title}
        </h1>
      </div>

      {/* Banner */}
      <div className="px-14 pb-14">
        <div className="relative flex aspect-[21/9] items-center justify-center overflow-hidden rounded-2xl bg-alt font-mono text-[12px] text-muted">
          <span>[ photo — {title} ]</span>
        </div>
      </div>

      {/* Body */}
      <div className="mx-auto max-w-[720px] px-14 pb-20 text-[16px] leading-[1.8] text-body">
        {bodyParagraphs.map((paragraph, i) => (
          <p key={i} className="mb-[18px]">
            {paragraph}
          </p>
        ))}
        <p className="text-[14px] leading-[1.6] text-body-muted italic">
          {tt(
            "news.stubNotice",
            "Full article content will come from the CMS once it's wired up — this is placeholder body copy standing in for now.",
          )}
        </p>
      </div>

      {/* Related */}
      {related.length > 0 && (
        <div className="border-t border-border px-14 py-16">
          <h2 className="mb-8 font-display text-[30px] font-normal">
            {tt("news.moreFrom", "More from the journal")}
          </h2>
          <div className="grid grid-cols-1 gap-x-7 gap-y-10 sm:grid-cols-2 md:grid-cols-3">
            {related.map((p) => (
              <NewsCard key={p.slug} post={p} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
