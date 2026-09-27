import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { LuPackageSearch } from "react-icons/lu";
import { getFeaturedProducts, getProducts } from "@/lib/products";
import { getRecentPosts } from "@/lib/news";
import { getTranslations, t } from "@/i18n/locales";
import { localizePath } from "@/i18n/paths";
import type { Locale } from "@/i18n/types";
import { BrewMethodShowcase } from "@/components/BrewMethodShowcase";
import { FaqSection } from "@/components/FaqSection";
import { HomeBrewVideo } from "@/components/HomeBrewVideo";
import { HomeProductCard } from "@/components/HomeProductCard";
import { HomeStoryBand } from "@/components/HomeStoryBand";
import { Marquee } from "@/components/Marquee";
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
  // Live from WooCommerce/WordPress — each fetch fails soft (skips its
  // section rather than failing the whole homepage) and all three run in
  // parallel instead of one-after-another, since none depends on another's
  // result. This alone cuts homepage TTFB by roughly the two slowest
  // round-trips that used to run in series.
  const [featuredBeans, allBeans, recentPosts] = await Promise.all([
    getFeaturedProducts().catch(() => []),
    getProducts({ revalidateSeconds: 60 }).catch(() => []),
    getRecentPosts(lang, 3).catch(() => []),
  ]);

  // The hero's signature ticker: the origins actually in the catalog right
  // now (data-driven, so it stays honest), or the three story words when the
  // catalog couldn't be reached.
  const origins = Array.from(
    new Set(allBeans.map((b) => b.origin).filter(Boolean)),
  ).slice(0, 8);
  const ticker =
    origins.length >= 3
      ? origins
      : [
          tt("home.intro.mosaic.farm", "Farm"),
          tt("home.intro.mosaic.roastery", "Roastery"),
          tt("home.intro.mosaic.cup", "Cup"),
        ];

  // The three chapters of the "farm → roastery → cup" story, shown right
  // under the intro copy that names them. Photographs only — each chapter
  // gets its own full band with a CTA further down the page.
  const introMosaic = [
    {
      src: "/assets/farm-cherries.jpg",
      alt: tt("home.intro.mosaic.farmAlt", "Freshly picked coffee cherries held in two hands"),
      caption: tt("home.intro.mosaic.farm", "Farm"),
    },
    {
      src: "/assets/roastery-drum-operator.jpg",
      alt: tt("home.intro.mosaic.roasteryAlt", "Roaster working the drum at the Epic roastery"),
      caption: tt("home.intro.mosaic.roastery", "Roastery"),
    },
    {
      src: "/assets/cafe-pourover-bar.jpg",
      alt: tt("home.intro.mosaic.cupAlt", "Pour-over drippers lined up on the café bar"),
      caption: tt("home.intro.mosaic.cup", "Cup"),
    },
  ];

  return (
    <div>
      {/* Hero — full-bleed and cinematic, with the origins ticker fused to
          its bottom edge so the first two things a visitor sees are the
          promise and the proof. */}
      <section className="relative flex min-h-[88svh] flex-col justify-end overflow-hidden">
        <Image
          src="/assets/hero-latte.jpg"
          alt="Barista pouring latte art"
          fill
          loading="eager"
          fetchPriority="high"
          className="object-cover"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(180deg, rgba(26,21,18,0.4) 0%, rgba(26,21,18,0.12) 36%, rgba(26,21,18,0.88) 100%)",
          }}
        />
        <div className="relative z-10 px-5 pb-12 text-kraft md:px-14 md:pb-16">
          <div className="eyebrow text-orange-light">{tt("home.hero.eyebrow")}</div>
          <h1 className="mt-5 max-w-[16ch] font-display text-[clamp(3.25rem,8.5vw,7.5rem)] leading-[0.94] tracking-[-0.03em] font-semibold text-balance">
            {tt("home.hero.titleLine1")}{" "}
            <span className="text-orange-light">{tt("home.hero.titleLine2")}</span>
          </h1>
          <p className="mt-6 max-w-[52ch] text-[17px] leading-[1.7] text-panel-body">
            {tt("home.hero.body")}
          </p>
          <div className="mt-8 flex flex-wrap gap-[14px]">
            <Link href={path("/coffee")} className="btn btn-primary btn-lg">
              {tt("home.hero.ctaShop")}
            </Link>
            <Link href={path("/visit")} className="btn btn-outline-light btn-lg">
              {tt("home.hero.ctaVisit")}
            </Link>
            <Link href={path("/track")} className="btn btn-quiet btn-lg">
              <LuPackageSearch size={16} strokeWidth={1.5} />
              {tt("home.hero.ctaTrack")}
            </Link>
          </div>
        </div>
        <div className="relative z-10 border-t border-kraft/15 bg-ink/30 backdrop-blur-sm">
          <Marquee
            items={ticker}
            className="py-4 font-mono text-[11px] tracking-[0.2em] text-kraft/85 uppercase md:text-[12px]"
            durationSeconds={48}
          />
        </div>
      </section>

      {/* Manifesto — the farm → roastery → cup story as one oversized
          editorial statement. The page's loudest typographic moment, and the
          bridge between the hero and the quieter intro below it. */}
      <section className="reveal overflow-hidden bg-ink text-kraft">
        <div className="px-5 py-24 md:px-14 md:py-32">
          <div className="h-px w-full bg-gradient-to-r from-orange via-orange/30 to-transparent" />
          <div className="mt-12 flex flex-col font-display text-[clamp(3rem,13vw,11rem)] leading-[0.88] tracking-[-0.035em]">
            <span>{tt("home.intro.mosaic.farm", "Farm")}</span>
            <span className="text-orange">{tt("home.intro.mosaic.roastery", "Roastery")}</span>
            <span>{tt("home.intro.mosaic.cup", "Cup")}</span>
          </div>
        </div>
      </section>

      {/* Intro */}
      <div className="reveal grid grid-cols-1 gap-12 px-5 md:px-14 pt-[88px] pb-12 md:grid-cols-2 md:gap-[72px]">
        <div>
          <div className="eyebrow text-orange-dark">{tt("home.intro.eyebrow")}</div>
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

      {/* Farm · Roastery · Cup — the intro's three words, as three photos. */}
      <div className="reveal grid grid-cols-1 gap-5 px-5 md:px-14 pb-[88px] sm:grid-cols-3">
        {introMosaic.map((item) => (
          <figure key={item.src} className="m-0">
            <div className="relative aspect-[4/3] overflow-hidden rounded-2xl">
              <Image
                src={item.src}
                alt={item.alt}
                fill
                sizes="(min-width: 640px) 30vw, 92vw"
                className="object-cover"
              />
            </div>
            <figcaption className="mt-3 font-mono text-[12px] tracking-[0.16em] text-body-muted uppercase">
              {item.caption}
            </figcaption>
          </figure>
        ))}
      </div>

      {/* The roastery — first of the three destination bands. */}
      <HomeStoryBand
        tone="dark"
        mediaSide="left"
        eyebrow={tt("home.roasteryBand.eyebrow")}
        title={tt("home.roasteryBand.title")}
        body={tt("home.roasteryBand.body")}
        points={[
          tt("home.roasteryBand.point1"),
          tt("home.roasteryBand.point2"),
          tt("home.roasteryBand.point3"),
        ]}
        lead={{
          src: "/assets/roaster-inspecting-roasted-beans.jpg",
          alt: tt("home.roasteryBand.leadAlt", "Roaster inspecting a handful of freshly roasted beans"),
        }}
        thumbs={[
          {
            src: "/assets/roastery-beans-drop.jpg",
            alt: tt("home.roasteryBand.thumb1Alt", "Roasted beans dropping into the cooling tray"),
          },
          {
            src: "/assets/roastery-machine.jpg",
            alt: tt("home.roasteryBand.thumb2Alt", "The drum roaster and its cooling tray"),
          },
          {
            src: "/assets/espresso-machine.jpg",
            alt: tt("home.roasteryBand.thumb3Alt", "Espresso machine at the bar"),
          },
        ]}
        primaryCta={{ href: path("/roastery"), label: tt("home.roasteryBand.cta") }}
        secondaryCta={{ href: path("/coffee"), label: tt("home.roasteryBand.ctaSecondary") }}
      />

      {/* From the roastery — a short vertical clip, its own section rather
          than tucked inside another one. */}
      <HomeBrewVideo />

      {/* Shop by how you brew — replaces the old sales-ranked Best Sellers
          grid with a customer-experience-first pick: tabs for Pour Over /
          Phin / Cold Brew, backed by a WooCommerce tag per bean (see
          Bean.brewMethods / BREW_METHOD_OPTIONS). Falls back to the full
          catalog per tab until products are tagged — see
          BrewMethodShowcase's own comment. */}
      <BrewMethodShowcase beans={allBeans} />

      {/* Featured beans — live from WooCommerce; section is skipped entirely
          if the catalog couldn't be reached rather than showing an empty grid. */}
      {featuredBeans.length > 0 && (
        <div className="reveal px-5 md:px-14 pb-[90px]">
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

      {/* The farm — second destination band, media on the right so the page
          alternates rather than reading as one repeated template. */}
      <HomeStoryBand
        tone="light"
        mediaSide="right"
        eyebrow={tt("home.farmBand.eyebrow")}
        title={tt("home.farmBand.title")}
        body={tt("home.farmBand.body")}
        points={[
          tt("home.farmBand.point1"),
          tt("home.farmBand.point2"),
          tt("home.farmBand.point3"),
        ]}
        lead={{
          src: "/assets/farm-drying-patio.jpg",
          alt: tt("home.farmBand.leadAlt", "Parchment coffee drying under a greenhouse dryer"),
        }}
        thumbs={[
          {
            src: "/assets/farm-harvest.jpg",
            alt: tt("home.farmBand.thumb1Alt", "Picker carrying a basket of ripe cherries"),
          },
          {
            src: "/assets/farm-hand-sorting.jpg",
            alt: tt("home.farmBand.thumb2Alt", "Hand-sorting green beans on a bamboo tray"),
          },
          {
            src: "/assets/farm-greenhouse.jpg",
            alt: tt("home.farmBand.thumb3Alt", "Sunrise over the drying greenhouses at the farm"),
          },
        ]}
        primaryCta={{ href: path("/coffee"), label: tt("home.farmBand.cta") }}
        secondaryCta={{ href: path("/roastery"), label: tt("home.farmBand.ctaSecondary") }}
      />

      {/* Latest from the journal — 3 most recent posts; section is skipped
          entirely if WordPress couldn't be reached, same as the WooCommerce
          sections above. */}
      {recentPosts.length > 0 && (
        <div className="reveal px-5 md:px-14 py-[90px]">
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

      {/* The café — third destination band, and the last thing on the page,
          so it carries two doors: the visit page (address, hours, map) and
          the menu. */}
      <HomeStoryBand
        tone="dark"
        mediaSide="left"
        eyebrow={tt("home.cafeStrip.eyebrow")}
        title={tt("home.cafeStrip.title")}
        body={tt("home.cafeStrip.body")}
        points={[
          tt("home.cafeStrip.point1"),
          tt("home.cafeStrip.point2"),
          tt("home.cafeStrip.point3"),
        ]}
        lead={{
          src: "/assets/cafe-storefront.jpg",
          alt: tt("home.cafeStrip.leadAlt", "The Epic café shopfront on Ngô Thời Nhiệm"),
        }}
        thumbs={[
          {
            src: "/assets/cafe-booth.jpg",
            alt: tt("home.cafeStrip.thumb1Alt", "Booth seating in the upstairs lounge"),
          },
          {
            src: "/assets/cafe-dining.jpg",
            alt: tt("home.cafeStrip.thumb2Alt", "Wooden tables along the café windows"),
          },
          {
            src: "/assets/cafe-craft-drink.jpg",
            alt: tt("home.cafeStrip.thumb3Alt", "A craft coffee drink served on a wooden tray"),
          },
        ]}
        primaryCta={{ href: path("/visit"), label: tt("home.cafeStrip.ctaVisit") }}
        secondaryCta={{ href: path("/shop"), label: tt("home.cafeStrip.ctaShop") }}
      />

      {/* FAQ — answer-first Q&A + FAQPage structured data. Placed last so it
          answers the remaining "what/where/does Epic…" questions a visitor or
          an AI answer engine has after the story sections. */}
      <FaqSection eyebrow={tt("faq.eyebrow")} title={tt("faq.title")} items={dict.faq.home.items} />
    </div>
  );
}
