import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { getBestSellers, getFeaturedProducts } from "@/lib/products";
import { getRecentPosts } from "@/lib/news";
import { getTranslations, t } from "@/i18n/locales";
import { localizePath } from "@/i18n/paths";
import type { Locale } from "@/i18n/types";
import { HomeProductCard } from "@/components/HomeProductCard";
import { NewsCard } from "@/components/NewsCard";
import { ProductListAnalytics } from "@/components/ProductListAnalytics";
import { buildAlternates, buildOpenGraph, buildTwitter } from "@/lib/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: Locale }>;
}): Promise<Metadata> {
  const { lang } = await params;
  const dict = getTranslations(lang);
  const title = t(dict, "meta.home.title");
  const description = t(dict, "meta.home.description");

  return {
    title,
    description,
    alternates: buildAlternates("/", lang),
    openGraph: buildOpenGraph({ title, description, pathname: "/", lang, image: "/assets/hero-latte.jpg" }),
    twitter: buildTwitter({ title, description, image: "/assets/hero-latte.jpg" }),
  };
}

export default async function HomePage({
  params,
}: {
  params: Promise<{ lang: Locale }>;
}) {
  const { lang } = await params;
  const dict = getTranslations(lang);
  const tt = (key: string, fallback?: string) => t(dict, key, fallback);
  const path = (href: string) => localizePath(href, lang);
  // Live from WooCommerce — if it's unreachable, just skip the section
  // rather than failing the whole homepage.
  const featuredBeans = await getFeaturedProducts().catch(() => []);
  // Live from WooCommerce, ranked by actual sales — if it's unreachable,
  // just skip the section rather than failing the whole homepage.
  const bestSellers = await getBestSellers().catch(() => []);
  // Live from WordPress — if it's unreachable, just skip the section rather
  // than failing the whole homepage.
  const recentPosts = await getRecentPosts(lang, 3).catch(() => []);

  return (
    <div>
      {/* Hero */}
      <div className="relative h-[660px]">
        <Image
          src="/assets/hero-latte.jpg"
          alt="Barista pouring latte art"
          fill
          priority
          className="object-cover"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(90deg, rgba(10,10,10,0.66) 0%, rgba(10,10,10,0.18) 55%, transparent 100%)",
          }}
        />
        <div className="absolute bottom-16 left-14 max-w-[640px] text-kraft">
          <div className="mb-5 font-mono text-[13px] tracking-[0.2em] text-orange-light uppercase">
            {tt("home.hero.eyebrow")}
          </div>
          <h1 className="font-display text-[80px] leading-[1.0] tracking-[-0.02em] font-semibold">
            {tt("home.hero.titleLine1")}
            <br />
            <span className="text-orange-light">{tt("home.hero.titleLine2")}</span>
          </h1>
          <p className="my-[26px] max-w-[460px] text-[17px] leading-[1.6] text-panel-body">
            {tt("home.hero.body")}
          </p>
          <div className="flex gap-[14px]">
            <Link
              href={path("/coffee")}
              className="rounded-full bg-orange px-[30px] py-[15px] text-[14px] tracking-[0.06em] text-white uppercase transition-opacity hover:opacity-90"
            >
              {tt("home.hero.ctaShop")}
            </Link>
            <Link
              href={path("/visit")}
              className="rounded-full border-[1.5px] border-kraft px-[30px] py-[15px] text-[14px] tracking-[0.06em] text-kraft uppercase transition-colors hover:bg-kraft hover:text-ink"
            >
              {tt("home.hero.ctaVisit")}
            </Link>
          </div>
        </div>
      </div>

      {/* Intro */}
      <div className="grid grid-cols-1 gap-12 px-14 py-[88px] md:grid-cols-2 md:gap-[72px]">
        <div>
          <div className="font-mono text-[13px] tracking-[0.16em] text-orange-dark uppercase">
            {tt("home.intro.eyebrow")}
          </div>
          <h2 className="mt-4 font-display text-[52px] leading-[1.08] font-normal">
            {tt("home.intro.title")}
          </h2>
        </div>
        <div className="self-center text-[16px] leading-[1.8] text-body">
          <p className="mb-[18px]">{tt("home.intro.body1")}</p>
          <p className="border-l-2 border-orange pl-5 font-display text-[22px] font-medium text-ink">
            {tt("home.intro.quote")}
          </p>
        </div>
      </div>

      {/* Best sellers — live from WooCommerce, ranked by actual sales;
          section is skipped entirely if the catalog couldn't be reached
          rather than showing an empty grid. */}
      {bestSellers.length > 0 && (
        <div className="px-14 pb-[90px]">
          <div className="mb-9 flex items-baseline justify-between border-t border-border pt-[30px]">
            <h2 className="font-display text-[40px] font-normal">
              {tt("home.bestSellers.title")}
            </h2>
            <Link
              href={path("/coffee")}
              className="text-[14px] tracking-[0.06em] text-orange-dark uppercase hover:text-ink"
            >
              {tt("home.bestSellers.viewAll")}
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-7 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {bestSellers.map((b) => (
              <HomeProductCard key={b.slug} bean={b} showBestSellerBadge listName="Best sellers" />
            ))}
          </div>
          <ProductListAnalytics beans={bestSellers} listName="Best sellers" />
        </div>
      )}

      {/* Featured beans — live from WooCommerce; section is skipped entirely
          if the catalog couldn't be reached rather than showing an empty grid. */}
      {featuredBeans.length > 0 && (
        <div className="px-14 pb-[90px]">
          <div className="mb-9 flex items-baseline justify-between border-t border-border pt-[30px]">
            <h2 className="font-display text-[40px] font-normal">{tt("home.featured.title")}</h2>
            <Link
              href={path("/coffee")}
              className="text-[14px] tracking-[0.06em] text-orange-dark uppercase hover:text-ink"
            >
              {tt("home.featured.viewAll")}
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-7 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {featuredBeans.map((b) => (
              <HomeProductCard key={b.slug} bean={b} listName="Featured" />
            ))}
          </div>
          <ProductListAnalytics beans={featuredBeans} listName="Featured" />
        </div>
      )}

      {/* Latest from the journal — 3 most recent posts; section is skipped
          entirely if WordPress couldn't be reached, same as the WooCommerce
          sections above. */}
      {recentPosts.length > 0 && (
      <div className="px-14 pb-[90px]">
        <div className="mb-9 flex items-baseline justify-between border-t border-border pt-[30px]">
          <h2 className="font-display text-[40px] font-normal">{tt("home.news.title")}</h2>
          <Link
            href={path("/news")}
            className="text-[14px] tracking-[0.06em] text-orange-dark uppercase hover:text-ink"
          >
            {tt("home.news.viewAll")}
          </Link>
        </div>
        <div className="grid grid-cols-1 gap-7 sm:grid-cols-2 md:grid-cols-3">
          {recentPosts.map((p) => (
            <NewsCard key={p.slug} post={p} />
          ))}
        </div>
      </div>
      )}

      {/* Café strip */}
      <div className="grid grid-cols-1 items-stretch md:grid-cols-[1.1fr_0.9fr]">
        <div className="relative min-h-[360px]">
          <Image
            src="/assets/interior-tables.jpg"
            alt="Café interior"
            fill
            sizes="(min-width: 768px) 55vw, 100vw"
            className="object-cover"
          />
        </div>
        <div className="flex flex-col justify-center bg-panel px-14 py-20 text-kraft">
          <div className="font-mono text-[13px] tracking-[0.16em] text-orange-light uppercase">
            {tt("home.cafeStrip.eyebrow")}
          </div>
          <h2 className="my-4 font-display text-[48px] leading-[1.1] font-normal">
            {tt("home.cafeStrip.title")}
          </h2>
          <p className="mb-7 text-[16px] leading-[1.75] text-panel-body">
            {tt("home.cafeStrip.body")}
          </p>
          <Link
            href={path("/visit")}
            className="self-start rounded-full border-[1.5px] border-kraft px-7 py-[14px] text-[14px] tracking-[0.06em] uppercase transition-colors hover:bg-kraft hover:text-ink"
          >
            {tt("home.cafeStrip.cta")}
          </Link>
        </div>
      </div>
    </div>
  );
}
