import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { LuPackageSearch } from "react-icons/lu";
import { getFlashSaleProduct, getProducts } from "@/lib/products";
import { FLASH_SALE_SLUG, resolveFlashSaleOffer } from "@/lib/flash-sale";
import { localizedProductCopy } from "@/lib/product-copy";
import {
  COUNTRY_PARAM,
  FEATURED_ORIGINS,
  matchesOriginCountry,
} from "@/lib/coffee-recommendations";
import { getRecentPosts } from "@/lib/news";
import { getEventLists } from "@/lib/events";
import { getTranslations, t } from "@/i18n/locales";
import { localizePath } from "@/i18n/paths";
import type { Locale } from "@/i18n/types";
import { BrewMethodShowcase } from "@/components/BrewMethodShowcase";
import { EventCard } from "@/components/EventCard";
import { FaqSection } from "@/components/FaqSection";
import { FlashSaleBanner } from "@/components/FlashSaleBanner";
import { HomepagePromotionModal } from "@/components/HomepagePromotionModal";
import { HomeStoryBand } from "@/components/HomeStoryBand";
import { Marquee } from "@/components/Marquee";
import { NewsCard } from "@/components/NewsCard";
import { TrackedLink } from "@/components/TrackedLink";
import { buildAlternates, buildOpenGraph, buildTwitter } from "@/lib/seo";
import { loadFaqCatalog } from "@/lib/support-faq-source";
import { faqGroupItems } from "@/lib/support-faq-context";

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
    openGraph: buildOpenGraph({
      title,
      description,
      pathname: "/",
      lang,
      image: "/assets/hero-latte.jpg",
    }),
    twitter: buildTwitter({
      title,
      description,
      image: "/assets/hero-latte.jpg",
    }),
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
  // section rather than failing the whole homepage) and all run in parallel.
  const [allBeans, recentPosts, faq, eventLists, flashSaleProduct] =
    await Promise.all([
      getProducts({ revalidateSeconds: 60 }).catch(() => []),
      getRecentPosts(lang, 3).catch(() => []),
      loadFaqCatalog(lang),
      getEventLists(lang).catch(() => null),
      getFlashSaleProduct(FLASH_SALE_SLUG),
    ]);

  // Only renders while WooCommerce actually has the promoted sample pack on
  // sale and in stock — see resolveFlashSaleOffer.
  const flashSaleOffer = resolveFlashSaleOffer(flashSaleProduct);
  const flashSaleName =
    flashSaleProduct && flashSaleOffer
      ? localizedProductCopy(flashSaleProduct, dict, tt, lang).name
      : "";

  // Only the next few upcoming events: the homepage is a doorway into the
  // calendar, not the calendar itself. Past events stay on /events.
  const upcomingEvents = (eventLists?.upcoming ?? []).slice(0, 3);

  // Featured origins (Vietnam to global origins) with live counts from the catalog.
  const originCards = FEATURED_ORIGINS.map((origin) => {
    const name = tt(`home.origins.countries.${origin}.name`, origin);
    const note = tt(`home.origins.countries.${origin}.note`, "");
    const count = allBeans.filter((bean) =>
      matchesOriginCountry(bean, origin),
    ).length;
    const href = path(`/coffee?${COUNTRY_PARAM}=${encodeURIComponent(origin)}`);
    return { origin, name, note, count, href };
  });

  // Hero bottom ticker: always foregrounds Vietnam, Brazil, Ethiopia, Kenya,
  // Colombia alongside live lot origins from the catalog.
  const featuredTickerItems = originCards.map((item) => item.name);
  const liveOrigins = Array.from(
    new Set(allBeans.map((b) => b.origin).filter(Boolean)),
  ).slice(0, 8);
  const seenTicker = new Set(featuredTickerItems.map((s) => s.toLowerCase()));
  const ticker = [
    ...featuredTickerItems,
    ...liveOrigins.filter((entry) => {
      const key = entry.toLowerCase();
      if (seenTicker.has(key)) return false;
      seenTicker.add(key);
      return true;
    }),
  ];

  return (
    <div>
      {/* Flash sale strip — sits above the hero so the promotion is the first
          thing on the page, and disappears by itself once the promoted packs
          are gone (see resolveFlashSaleOffer). */}
      {flashSaleOffer && (
        <FlashSaleBanner
          offer={flashSaleOffer}
          productName={flashSaleName}
          locale={lang}
        />
      )}

      {/* Homepage advertising popup: January 2027 machine rental creative when
          active, with the existing live flash-sale creative preserved as its
          own fallback creative. */}
      <HomepagePromotionModal
        offer={flashSaleOffer}
        productName={flashSaleName}
        locale={lang}
      />

      {/* Hero — immediate clarity on what EPIC sells (freshly roasted specialty
          coffee from Vietnam to global origins) with the 2-gu taste selector
          sitting directly beneath the fold. */}
      <section className="relative flex min-h-[76svh] flex-col justify-end overflow-hidden md:min-h-[82svh]">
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
              "linear-gradient(180deg, rgba(26,21,18,0.42) 0%, rgba(26,21,18,0.16) 36%, rgba(26,21,18,0.9) 100%)",
          }}
        />
        <div className="relative z-10 px-5 pt-24 pb-10 text-kraft md:px-14 md:pb-14">
          <div className="eyebrow text-orange-light">
            {tt("home.hero.eyebrow")}
          </div>
          <h1 className="mt-4 max-w-[18ch] font-display text-[clamp(2.85rem,7.8vw,6.75rem)] leading-[0.95] tracking-[-0.03em] font-semibold text-balance">
            {tt("home.hero.titleLine1")}
            <span className="block text-orange-light">
              {tt("home.hero.titleLine2")}
            </span>
          </h1>
          <p className="mt-4 max-w-[54ch] text-[15px] leading-[1.6] text-panel-body md:text-[17px]">
            {tt("home.hero.body")}
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            {allBeans.length > 0 ? (
              <a
                href="#home-coffee-selection"
                className="btn btn-primary btn-lg"
              >
                {tt("home.hero.ctaShop")}
              </a>
            ) : (
              <TrackedLink
                href="/coffee"
                action="browse_coffee"
                placement="home_hero"
                className="btn btn-primary btn-lg"
              >
                {tt("home.hero.ctaShop")}
              </TrackedLink>
            )}
            <TrackedLink
              href="/coffee"
              action="browse_coffee"
              placement="home_hero"
              className="btn btn-outline-light btn-lg"
            >
              {tt("home.hero.ctaExploreAll", "Shop all coffee")}
            </TrackedLink>
            <TrackedLink
              href="/track"
              action="view_details"
              placement="home_hero"
              className="btn btn-quiet btn-lg"
            >
              <LuPackageSearch size={16} strokeWidth={1.5} />
              {tt("home.hero.ctaTrack")}
            </TrackedLink>
          </div>

          {/* Featured Origin Pills — 1-click entry into Vietnam & global origins */}
          <nav
            aria-label={tt("home.hero.originsLabel", "Featured origins")}
            className="mt-8 max-w-[680px]"
          >
            <div className="font-mono text-[11px] tracking-[0.18em] text-kraft/65 uppercase">
              {tt("home.hero.originsLabel", "Featured origins")}
            </div>
            <ul className="mt-2.5 flex flex-wrap gap-2">
              {originCards.map((item) => (
                <li key={item.origin}>
                  <Link
                    href={item.href}
                    className="inline-flex min-h-11 items-center rounded-full border border-kraft/25 px-3.5 py-1.5 font-mono text-[11px] tracking-[0.1em] text-kraft/90 uppercase transition-colors hover:border-kraft hover:bg-kraft/12 hover:text-kraft"
                  >
                    {item.name}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        <div className="relative z-10 border-t border-kraft/15 bg-ink/35 backdrop-blur-sm">
          <Marquee
            items={ticker}
            className="py-3.5 font-mono text-[11px] tracking-[0.2em] text-kraft/85 uppercase md:text-[12px]"
            durationSeconds={48}
          />
        </div>
      </section>

      {/* Section 2 — Instant 2-Gu Taste Recommendation Selector */}
      <BrewMethodShowcase beans={allBeans} />

      {/* Section 3 — Origin Showcase Strip ("Từ Việt Nam đến thế giới") */}
      <section
        id="home-origins"
        className="cv-auto scroll-mt-24 px-5 pb-14 md:px-14 md:pb-20"
      >
        <div className="border-t border-border pt-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="eyebrow text-orange-dark">
                {tt("home.origins.eyebrow", "Origins · Vietnam & Global")}
              </div>
              <h2 className="mt-2 max-w-[26ch] font-display text-[30px] leading-[1.1] font-normal sm:text-[40px]">
                {tt(
                  "home.origins.title",
                  "From Vietnam highlands to global origins",
                )}
              </h2>
            </div>
            <Link
              href={path("/coffee")}
              className="text-[14px] tracking-[0.06em] text-orange-dark uppercase transition-colors hover:text-ink"
            >
              {tt("home.origins.viewAll", "View all origins →")}
            </Link>
          </div>
          <p className="mt-2.5 max-w-[60ch] text-[15px] leading-[1.6] text-body-muted">
            {tt("home.origins.body")}
          </p>

          <div className="mt-6 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
            {originCards.map((item) => {
              const countText =
                item.count > 0
                  ? tt("home.origins.countLabel", "{} coffees").replace(
                      "{}",
                      String(item.count),
                    )
                  : tt("home.origins.exploreOrigin", "Explore");
              return (
                <Link
                  key={item.origin}
                  href={item.href}
                  className="group flex min-h-11 flex-col justify-between rounded-2xl border border-border bg-alt/55 p-5 transition-colors hover:border-ink hover:bg-alt"
                >
                  <div>
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="font-display text-[22px] leading-[1.15] font-normal text-ink transition-colors group-hover:text-orange-dark">
                        {item.name}
                      </h3>
                    </div>
                    {item.note && (
                      <p className="mt-2 text-[13px] leading-[1.55] text-body-muted">
                        {item.note}
                      </p>
                    )}
                  </div>
                  <div className="mt-4 flex items-center justify-between border-t border-border/80 pt-3 font-mono text-[11px] tracking-[0.06em] text-orange-dark uppercase">
                    <span>{countText}</span>
                    <span
                      aria-hidden="true"
                      className="transition-transform group-hover:translate-x-0.5"
                    >
                      →
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* Roastery & Sourcing — real proof of roasting in Saigon since 2014 */}
      <HomeStoryBand
        id="home-roastery"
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
          alt: tt(
            "home.roasteryBand.leadAlt",
            "Roaster inspecting a handful of freshly roasted beans",
          ),
        }}
        thumbs={[
          {
            src: "/assets/roastery-beans-drop.jpg",
            alt: tt(
              "home.roasteryBand.thumb1Alt",
              "Roasted beans dropping into the cooling tray",
            ),
          },
          {
            src: "/assets/roastery-machine.jpg",
            alt: tt(
              "home.roasteryBand.thumb2Alt",
              "The drum roaster and its cooling tray",
            ),
          },
          {
            src: "/assets/espresso-machine.jpg",
            alt: tt(
              "home.roasteryBand.thumb3Alt",
              "Espresso machine at the bar",
            ),
          },
        ]}
        primaryCta={{ href: path("/coffee"), label: tt("home.roasteryBand.ctaSecondary") }}
        secondaryCta={{ href: path("/roastery"), label: tt("home.roasteryBand.cta") }}
      />

      {/* Café — 49 Ngô Thời Nhiệm, Q3 */}
      <HomeStoryBand
        id="home-cafe"
        tone="light"
        mediaSide="right"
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
          alt: tt(
            "home.cafeStrip.leadAlt",
            "The Epic café shopfront on Ngô Thời Nhiệm",
          ),
        }}
        thumbs={[
          {
            src: "/assets/cafe-booth.jpg",
            alt: tt(
              "home.cafeStrip.thumb1Alt",
              "Booth seating in the upstairs lounge",
            ),
          },
          {
            src: "/assets/cafe-dining.jpg",
            alt: tt(
              "home.cafeStrip.thumb2Alt",
              "Wooden tables along the café windows",
            ),
          },
          {
            src: "/assets/cafe-craft-drink.jpg",
            alt: tt(
              "home.cafeStrip.thumb3Alt",
              "A craft coffee drink served on a wooden tray",
            ),
          },
        ]}
        primaryCta={{ href: path("/visit"), label: tt("home.cafeStrip.ctaVisit") }}
        secondaryCta={{ href: path("/shop"), label: tt("home.cafeStrip.ctaShop") }}
      />

      {/* Events — shown only when upcoming events exist */}
      {upcomingEvents.length > 0 && (
        <section
          id="home-events"
          className="reveal scroll-mt-24 px-5 py-14 md:px-14 md:py-16"
        >
          <div className="mb-8 flex flex-wrap items-baseline justify-between gap-3 border-t border-border pt-7">
            <div>
              <div className="font-mono text-[11px] tracking-[0.14em] text-orange-dark uppercase">
                {tt("home.events.eyebrow")}
              </div>
              <h2 className="mt-2 font-display text-[36px] leading-[1.1] font-normal md:text-[40px]">
                {tt("home.events.title")}
              </h2>
            </div>
            <Link
              href={path("/events")}
              className="text-[14px] tracking-[0.06em] text-orange-dark uppercase transition-colors hover:text-ink"
            >
              {tt("home.events.viewAll")}
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-7 sm:grid-cols-2 md:grid-cols-3">
            {upcomingEvents.map((event) => (
              <EventCard
                key={event.id}
                event={event}
                lang={lang}
                dict={dict}
                t={t}
              />
            ))}
          </div>
        </section>
      )}

      {/* Latest from the journal — 3 most recent posts */}
      {recentPosts.length > 0 && (
        <section className="reveal px-5 py-14 md:px-14 md:py-16">
          <div className="mb-8 flex items-baseline justify-between gap-3 border-t border-border pt-7">
            <h2 className="font-display text-[36px] leading-[1.1] font-normal md:text-[40px]">
              {tt("home.news.title")}
            </h2>
            <Link
              href={path("/news")}
              className="text-[14px] tracking-[0.06em] text-orange-dark uppercase transition-colors hover:text-ink"
            >
              {tt("home.news.viewAll")}
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-7 sm:grid-cols-2 md:grid-cols-3">
            {recentPosts.map((p) => (
              <NewsCard key={p.slug} post={p} />
            ))}
          </div>
        </section>
      )}

      {/* FAQ — answer-first Q&A + FAQPage structured data */}
      <FaqSection
        eyebrow={tt("faq.eyebrow")}
        title={tt("faq.title")}
        items={faqGroupItems(faq, "home")}
      />
    </div>
  );
}
