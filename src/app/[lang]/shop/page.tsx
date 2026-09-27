import type { Metadata } from "next";
import Image from "next/image";
import { pourovers, espresso } from "@/lib/data";
import { getTranslations, t } from "@/i18n/locales";
import { localizePath } from "@/i18n/paths";
import type { Locale } from "@/i18n/types";
import { HomeStoryBand } from "@/components/HomeStoryBand";
import { buildCafeMenu } from "@/lib/public-api/menu";
import { absoluteUrl, buildAlternates, buildOpenGraph, buildTwitter, toJsonLdScript } from "@/lib/seo";

/** schema.org Menu for the drink board rendered below — the pour-over bar and
 *  espresso bar, with the same localized tasting notes the page shows. No
 *  `offers`: the board is deliberately price-less ("no prices, just what's on
 *  offer"), so the markup stays true to the visible content. */
function buildMenuJsonLd(lang: Locale, name: string) {
  const menu = buildCafeMenu(lang);
  return {
    "@context": "https://schema.org",
    "@type": "Menu",
    name,
    url: absoluteUrl(localizePath("/shop", lang)),
    hasMenuSection: menu.sections.map((section) => ({
      "@type": "MenuSection",
      name: section.title,
      hasMenuItem: section.items.map((item) => ({
        "@type": "MenuItem",
        name: item.name,
        description: item.notes,
      })),
    })),
  };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: Locale }>;
}): Promise<Metadata> {
  const { lang } = await params;
  const dict = getTranslations(lang);
  const title = t(dict, "meta.shop.title");
  const description = t(dict, "meta.shop.description");

  return {
    title,
    description,
    alternates: buildAlternates("/shop", lang),
    openGraph: buildOpenGraph({ title, description, pathname: "/shop", lang, image: "/assets/drink.jpg" }),
    twitter: buildTwitter({ title, description, image: "/assets/drink.jpg" }),
  };
}

export default async function ShopPage({
  params,
}: {
  params: Promise<{ lang: Locale }>;
}) {
  const { lang } = await params;
  const dict = getTranslations(lang);
  const tt = (key: string, fallback?: string) => t(dict, key, fallback);
  const path = (href: string) => localizePath(href, lang);

  // The shop's three chapters — space, people, drink — shown as a photo
  // mosaic right under the intro, then told in full below as their own
  // story bands. Mirrors the farm/roastery/cup mosaic on the homepage.
  const mosaic = [
    {
      src: "/assets/lounge.jpg",
      alt: tt("shop.mosaic.spaceAlt", "Sunlight across the café's wooden tables"),
      caption: tt("shop.mosaic.space"),
    },
    {
      src: "/assets/cafe-pourover-bar.jpg",
      alt: tt("shop.mosaic.peopleAlt", "Barista lining up pour-over drippers at the bar"),
      caption: tt("shop.mosaic.people"),
    },
    {
      src: "/assets/drink.jpg",
      alt: tt("shop.mosaic.drinkAlt", "Latte art in a ceramic cup"),
      caption: tt("shop.mosaic.drink"),
    },
  ];

  return (
    <div>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: toJsonLdScript(buildMenuJsonLd(lang, tt("meta.shop.title"))) }}
      />
      {/* Hero */}
      <div className="relative h-[500px]">
        <Image
          src="/assets/interior-overhead.jpg"
          alt="Café overhead"
          fill
          loading="eager"
          fetchPriority="high"
          className="object-cover"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(180deg, rgba(10,10,10,0.35), rgba(10,10,10,0.7))",
          }}
        />
        <div className="absolute bottom-14 left-14 text-kraft">
          <div className="mb-4 font-mono text-[13px] tracking-[0.2em] text-orange-light uppercase">
            {tt("shop.hero.eyebrow")}
          </div>
          <h1 className="font-display text-[76px] leading-[1.0] font-normal">
            {tt("shop.hero.title")}
          </h1>
        </div>
      </div>

      {/* Intro */}
      <div className="grid grid-cols-1 gap-12 px-5 md:px-14 pt-[88px] pb-12 md:grid-cols-2 md:gap-[72px]">
        <div>
          <div className="font-mono text-[13px] tracking-[0.16em] text-orange-dark uppercase">
            {tt("shop.intro.eyebrow")}
          </div>
          <h2 className="mt-4 font-display text-[52px] leading-[1.08] font-normal">
            {tt("shop.intro.title")}
          </h2>
        </div>
        <div className="self-center text-[16px] leading-[1.8] text-body">
          <p>{tt("shop.intro.body")}</p>
        </div>
      </div>

      {/* Space · People · Drink — the intro's three words, as three photos. */}
      <div className="grid grid-cols-1 gap-5 px-5 md:px-14 pb-[88px] sm:grid-cols-3">
        {mosaic.map((item) => (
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

      {/* Space */}
      <HomeStoryBand
        tone="light"
        mediaSide="left"
        eyebrow={tt("shop.space.eyebrow")}
        title={tt("shop.space.title")}
        body={tt("shop.space.body")}
        points={[
          tt("shop.space.point1"),
          tt("shop.space.point2"),
          tt("shop.space.point3"),
        ]}
        lead={{
          src: "/assets/lounge.jpg",
          alt: tt("shop.space.leadAlt", "Booth seating in the upstairs lounge"),
        }}
        thumbs={[
          { src: "/assets/patio.jpg", alt: tt("shop.space.thumb1Alt", "The patio out front in the afternoon light") },
          { src: "/assets/interior-tables.jpg", alt: tt("shop.space.thumb2Alt", "Wooden tables along the café windows") },
          { src: "/assets/wall-sign.jpg", alt: tt("shop.space.thumb3Alt", "The Epic sign on the café wall") },
        ]}
        primaryCta={{ href: path("/visit"), label: tt("shop.space.cta") }}
        secondaryCta={{ href: path("/roastery"), label: tt("shop.space.ctaSecondary") }}
      />

      {/* People */}
      <HomeStoryBand
        tone="dark"
        mediaSide="right"
        eyebrow={tt("shop.people.eyebrow")}
        title={tt("shop.people.title")}
        body={tt("shop.people.body")}
        points={[
          tt("shop.people.point1"),
          tt("shop.people.point2"),
          tt("shop.people.point3"),
        ]}
        lead={{
          src: "/assets/cafe-pourover-bar.jpg",
          alt: tt("shop.people.leadAlt", "Barista lining up pour-over drippers at the bar"),
        }}
        thumbs={[
          { src: "/assets/bar-counter.jpg", alt: tt("shop.people.thumb1Alt", "The espresso bar mid-service") },
          { src: "/assets/roaster-passion.jpg", alt: tt("shop.people.thumb2Alt", "Roasters bagging a fresh batch") },
          { src: "/assets/espresso-machine.jpg", alt: tt("shop.people.thumb3Alt", "Pulling a shot on the espresso machine") },
        ]}
        primaryCta={{ href: path("/roastery"), label: tt("shop.people.cta") }}
        secondaryCta={{ href: path("/coffee"), label: tt("shop.people.ctaSecondary") }}
      />

      {/* Drink */}
      <HomeStoryBand
        tone="light"
        mediaSide="left"
        eyebrow={tt("shop.drink.eyebrow")}
        title={tt("shop.drink.title")}
        body={tt("shop.drink.body")}
        points={[
          tt("shop.drink.point1"),
          tt("shop.drink.point2"),
          tt("shop.drink.point3"),
        ]}
        lead={{
          src: "/assets/drink.jpg",
          alt: tt("shop.drink.leadAlt", "A signature drink on the bar"),
        }}
        thumbs={[
          { src: "/assets/pourover.jpg", alt: tt("shop.drink.thumb1Alt", "Pour-over station mid-brew") },
          { src: "/assets/cafe-craft-drink.jpg", alt: tt("shop.drink.thumb2Alt", "A craft coffee drink on a wooden tray") },
          { src: "/assets/hero-latte.jpg", alt: tt("shop.drink.thumb3Alt", "Latte art in a ceramic cup") },
        ]}
        primaryCta={{ href: path("/coffee"), label: tt("shop.drink.cta") }}
        secondaryCta={{ href: path("/visit"), label: tt("shop.drink.ctaSecondary") }}
      />

      {/* On the board today — no prices, just what's on offer. */}
      <div className="grid grid-cols-1 gap-12 px-5 md:px-14 py-20 md:grid-cols-2 md:gap-[72px]">
        <div>
          <h2 className="mb-2 font-display text-[34px] font-normal">
            {tt("shop.pourover.title")}
          </h2>
          <div className="mb-5 font-mono text-[12px] tracking-[0.1em] text-orange-dark">
            {tt("shop.pourover.label")}
          </div>
          {pourovers.map((m) => (
            <div key={m.id} className="border-b border-border py-[15px]">
              <span className="text-[16px]">{m.name}</span>{" "}
              <span className="text-[14px] text-muted">
                · {tt(`pourovers.${m.id}.notes`, m.notes)}
              </span>
            </div>
          ))}
        </div>
        <div>
          <h2 className="mb-2 font-display text-[34px] font-normal">
            {tt("shop.espresso.title")}
          </h2>
          <div className="mb-5 font-mono text-[12px] tracking-[0.1em] text-orange-dark">
            {tt("shop.espresso.label")}
          </div>
          {espresso.map((m) => (
            <div key={m.id} className="border-b border-border py-[15px]">
              <span className="text-[16px]">{m.name}</span>{" "}
              <span className="text-[14px] text-muted">
                · {tt(`espressoMenu.${m.id}.notes`, m.notes)}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
