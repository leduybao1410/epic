import type { Metadata } from "next";
import Link from "next/link";
import { getFeaturedPost, getOtherPosts, formatPostDate } from "@/lib/news";
import { getTranslations, t } from "@/i18n/locales";
import { localizePath } from "@/i18n/paths";
import type { Locale } from "@/i18n/types";
import { NewsGrid } from "@/components/NewsGrid";
import { buildAlternates, buildOpenGraph, buildTwitter } from "@/lib/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: Locale }>;
}): Promise<Metadata> {
  const { lang } = await params;
  const dict = getTranslations(lang);
  const title = t(dict, "meta.news.title");
  const description = t(dict, "meta.news.description");

  return {
    title,
    description,
    alternates: buildAlternates("/news", lang),
    openGraph: buildOpenGraph({ title, description, pathname: "/news", lang }),
    twitter: buildTwitter({ title, description }),
  };
}

export default async function NewsPage({
  params,
}: {
  params: Promise<{ lang: Locale }>;
}) {
  const { lang } = await params;
  const dict = getTranslations(lang);
  const tt = (key: string, fallback?: string) => t(dict, key, fallback);
  const path = (href: string) => localizePath(href, lang);

  // Live from WordPress — if it's unreachable, show an empty-state message
  // rather than failing the whole page.
  const featured = await getFeaturedPost(lang).catch(() => null);
  const otherPosts = featured ? await getOtherPosts(lang, featured.slug).catch(() => []) : [];
  const featuredTitle = featured?.title ?? "";
  const featuredExcerpt = featured?.excerpt ?? "";

  return (
    <div>
      {/* Intro */}
      <div className="border-b border-border px-14 pt-[76px] pb-14">
        <div className="font-mono text-[13px] tracking-[0.16em] text-orange-dark uppercase">
          {tt("news.eyebrow")}
        </div>
        <h1 className="my-[14px] font-display text-[60px] leading-[1.05] font-normal">
          {tt("news.title")}
        </h1>
        <p className="max-w-[620px] text-[17px] leading-[1.6] text-body">{tt("news.body")}</p>
      </div>

      {!featured ? (
        <div className="px-14 py-24 text-center text-[15px] text-body-muted">
          {tt("news.unavailable", "The journal couldn't be loaded right now — please check back shortly.")}
        </div>
      ) : (
        <>
          {/* Featured banner — the latest post, full width */}
          <div className="px-14 pt-14 pb-4">
            <Link
              href={path(`/news/${featured.slug}`)}
              className="group grid grid-cols-1 overflow-hidden rounded-2xl border border-border md:grid-cols-2"
            >
              <div className="relative flex aspect-[4/3] items-center justify-center overflow-hidden bg-alt font-mono text-[12px] text-muted md:aspect-auto">
                {featured.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- external CMS-hosted photo, not part of the local asset pipeline
                  <img
                    src={featured.imageUrl}
                    alt={featuredTitle}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span>[ photo — {featuredTitle} ]</span>
                )}
              </div>
              <div className="flex flex-col justify-center gap-3 p-10 md:p-12">
                <div className="flex items-center gap-3">
                  <span className="w-fit rounded-full border border-border-strong px-[10px] py-1 font-mono text-[10px] tracking-[0.1em] text-body uppercase">
                    {tt(`news.filters.${featured.category}`)}
                  </span>
                  <span className="font-mono text-[12px] tracking-[0.08em] text-orange-dark">
                    {formatPostDate(featured.date, lang)}
                  </span>
                </div>
                <h2 className="font-display text-[32px] leading-[1.15] font-normal transition-colors group-hover:text-orange">
                  {featuredTitle}
                </h2>
                <p className="text-[15px] leading-[1.6] text-body-muted">{featuredExcerpt}</p>
                <div className="mt-2 font-mono text-[12px] tracking-[0.06em] text-orange uppercase">
                  {tt("news.readMore", "Read more →")}
                </div>
              </div>
            </Link>
          </div>

          {/* Category filter + grid */}
          <div className="px-14 pt-10 pb-24">
            <NewsGrid posts={otherPosts} />
          </div>
        </>
      )}
    </div>
  );
}
