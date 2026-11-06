import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { LuPackageSearch } from "react-icons/lu";
import { getFeaturedProducts, getFlashSaleProduct, getProducts } from "@/lib/products";
import { FLASH_SALE_SLUG, resolveFlashSaleOffer } from "@/lib/flash-sale";
import { localizedProductCopy } from "@/lib/product-copy";
import { getRecentPosts } from "@/lib/news";
import { getEventLists } from "@/lib/events";
import { getTranslations, t } from "@/i18n/locales";
import { localizePath } from "@/i18n/paths";
import type { Locale } from "@/i18n/types";
import { BrewMethodShowcase } from "@/components/BrewMethodShowcase";
import { EventCard } from "@/components/EventCard";
import { FaqSection } from "@/components/FaqSection";
import { FlashSaleBanner } from "@/components/FlashSaleBanner";
import { FlashSalePromotionModal } from "@/components/FlashSalePromotionModal";
import { HomeBrewVideo } from "@/components/HomeBrewVideo";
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
  const [featuredBeans, allBeans, recentPosts, faq, eventLists, flashSaleProduct] = await Promise.all([
    getFeaturedProducts().catch(() => []),
    getProducts({ revalidateSeconds: 60 }).catch(() => []),
    getRecentPosts(lang, 3).catch(() => []),
    loadFaqCatalog(lang),
    getEventLists(lang).catch(() => null),
    getFlashSaleProduct(FLASH_SALE_SLUG),
  ]);

  // Only renders while WooCommerce actually has the promoted sample pack on
  // sale and in stock — see resolveFlashSaleOffer. The banner ends itself
  // when the promoted quantity sells out.
  const flashSaleOffer = resolveFlashSaleOffer(flashSaleProduct);
  const flashSaleName = flashSaleProduct && flashSaleOffer
    ? localizedProductCopy(flashSaleProduct, dict, tt, lang).name
    : "";

  // Only the next few upcoming events: the homepage is a doorway into the
  // calendar, not the calendar itself. Past events stay on /events.
  const upcomingEvents = (eventLists?.upcoming ?? []).slice(0, 3);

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

  // Jump links in the hero. Every target is a section that is always on the
  // page, so the quick navigation never leads to a dead anchor; the coffee
  // entry drops out only when the live catalogue is unreachable (that section
  // renders nothing in that case).
  const quickNav = [
    ...(allBeans.length > 0
      ? [{ href: "#home-coffee-selection", label: tt("home.quickNav.coffee") }]
      : []),
    { href: "#home-events", label: tt("home.quickNav.events") },
    { href: "#home-roastery", label: tt("home.quickNav.roastery") },
    { href: "#home-farm", label: tt("home.quickNav.farm") },
    { href: "#home-cafe", label: tt("home.quickNav.cafe") },
  ];

  return (
    <div>
      {/* Flash sale strip — sits above the hero so the promotion is the first
          thing on the page, and disappears by itself once the promoted packs
          are gone (see resolveFlashSaleOffer). */}
      {flashSaleOffer && (
        <FlashSaleBanner offer={flashSaleOffer} productName={flashSaleName} locale={lang} />
      )}

      {/* Same offer as a one-a-day popup. Kept on the homepage, where the
          offer is already resolved for the banner, instead of making every
          page in the layout pay for a WooCommerce round-trip. */}
      {flashSaleOffer && (
        <FlashSalePromotionModal
          offer={flashSaleOffer}
          productName={flashSaleName}
          locale={lang}
        />
      )}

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
          <p className="mt-5 max-w-[52ch] text-[15px] leading-[1.6] text-panel-body md:text-[17px]">
            {tt("home.hero.body")}
          </p>
          <div className="mt-8 flex flex-wrap gap-[14px]">
            <TrackedLink href="/coffee" action="browse_coffee" placement="home_hero" className="btn btn-primary btn-lg">
              {tt("home.hero.ctaShop")}
            </TrackedLink>
            <TrackedLink href="/visit" action="view_details" placement="home_hero" className="btn btn-outline-light btn-lg">
              {tt("home.hero.ctaVisit")}
            </TrackedLink>
            <TrackedLink href="/track" action="view_details" placement="home_hero" className="btn btn-quiet btn-lg">
              <LuPackageSearch size={16} strokeWidth={1.5} />
              {tt("home.hero.ctaTrack")}
            </TrackedLink>
          </div>

          {/* Quick navigation — the hero's promise, turned into jump links so
              a first-time visitor can reach the part of the page they came
              for without scrolling through the story. */}
          <nav aria-label={tt("home.quickNav.label")} className="mt-10 max-w-[660px]">
            <div className="font-mono text-[11px] tracking-[0.18em] text-kraft/60 uppercase">
              {tt("home.quickNav.label")}
            </div>
            <ul className="mt-3 flex flex-wrap gap-2">
              {quickNav.map((item) => (
                <li key={item.href}>
                  <a
                    href={item.href}
                    className="inline-flex items-center rounded-full border border-kraft/25 px-3.5 py-1.5 font-mono text-[11px] tracking-[0.12em] text-kraft/85 uppercase transition-colors hover:border-kraft hover:bg-kraft/10 hover:text-kraft"
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        <div className="relative z-10 border-t border-kraft/15 bg-ink/30 backdrop-blur-sm">
          <Marquee
            items={ticker}
            className="py-4 font-mono text-[11px] tracking-[0.2em] text-kraft/85 uppercase md:text-[12px]"
            durationSeconds={48}
          />
        </div>
      </section>

      <BrewMethodShowcase beans={allBeans} featuredBeans={featuredBeans} />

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

      {/* The farm — second destination band, media on the right so the page
          alternates rather than reading as one repeated template. */}
      <HomeStoryBand
        id="home-farm"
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

      {/* Events — the next few dates from the administrator-managed calendar.
          Kept on the page even when the calendar is empty so the hero's quick
          navigation always has a real target, and so a visitor learns Epic
          runs events at all. */}
      <section id="home-events" className="reveal scroll-mt-24 px-5 py-[90px] md:px-14">
        <div className="mb-9 flex flex-wrap items-baseline justify-between gap-3 border-t border-border pt-[30px]">
          <div>
            <div className="font-mono text-[11px] tracking-[0.14em] text-orange-dark uppercase">
              {tt("home.events.eyebrow")}
            </div>
            <h2 className="mt-2 font-display text-[40px] leading-[1.1] font-normal">
              {tt("home.events.title")}
            </h2>
          </div>
          <Link
            href={path("/events")}
            className="text-[14px] tracking-[0.06em] text-orange-dark uppercase hover:text-ink"
          >
            {tt("home.events.viewAll")}
          </Link>
        </div>
        {upcomingEvents.length > 0 ? (
          <div className="grid grid-cols-1 gap-7 sm:grid-cols-2 md:grid-cols-3">
            {upcomingEvents.map((event) => (
              <EventCard key={event.id} event={event} lang={lang} dict={dict} t={t} />
            ))}
          </div>
        ) : (
          <p className="rounded-2xl border border-border bg-alt/50 px-6 py-8 text-[15px] leading-[1.7] text-body-muted">
            {tt("home.events.empty")}
          </p>
        )}
      </section>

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
        id="home-cafe"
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
      <FaqSection eyebrow={tt("faq.eyebrow")} title={tt("faq.title")} items={faqGroupItems(faq, "home")} />
    </div>
  );
}
