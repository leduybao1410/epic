import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { getTranslations, t } from "@/i18n/locales";
import { localizePath } from "@/i18n/paths";
import type { Locale } from "@/i18n/types";
import { WholesaleForm } from "@/components/WholesaleForm";
import {
  RENTAL_PROMOTION_PATH,
  RENTAL_PROMOTION_TERMS,
  formatVnd,
} from "@/lib/promotion-2027";
import {
  SITE_ORG_ID,
  SITE_WEBSITE_ID,
  absoluteUrl,
  buildAlternates,
  buildOpenGraph,
  buildTwitter,
  toJsonLdScript,
} from "@/lib/seo";

function buildPromotionJsonLd(lang: Locale) {
  const dict = getTranslations(lang);
  const tt = (key: string, fallback?: string) => t(dict, key, fallback);
  const pathname = RENTAL_PROMOTION_PATH;
  const url = absoluteUrl(localizePath(pathname, lang));

  return {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: tt("meta.promotion2027.title"),
    description: tt("meta.promotion2027.description"),
    url,
    inLanguage: lang,
    isPartOf: { "@type": "WebSite", "@id": SITE_WEBSITE_ID },
    about: { "@id": SITE_ORG_ID },
    mainEntity: {
      "@type": "OfferCatalog",
      name: tt("promotion2027.hero.title"),
      itemListElement: [
        {
          "@type": "Offer",
          name: tt("promotion2027.rental.standardTitle"),
          description: `${formatVnd(RENTAL_PROMOTION_TERMS.standardMonthlyRentVnd)}${tt("promotion2027.perMonth")}`,
          price: String(RENTAL_PROMOTION_TERMS.standardMonthlyRentVnd),
          priceCurrency: "VND",
          itemOffered: {
            "@type": "Service",
            name: tt("promotion2027.rental.standardTitle"),
            provider: { "@id": SITE_ORG_ID },
          },
        },
        {
          "@type": "Offer",
          name: tt("promotion2027.rental.epicTitle"),
          description: `${formatVnd(RENTAL_PROMOTION_TERMS.epicCoffeeCustomerMonthlyRentVnd)}${tt("promotion2027.perMonth")}`,
          price: String(RENTAL_PROMOTION_TERMS.epicCoffeeCustomerMonthlyRentVnd),
          priceCurrency: "VND",
          itemOffered: {
            "@type": "Service",
            name: tt("promotion2027.rental.epicTitle"),
            provider: { "@id": SITE_ORG_ID },
          },
        },
        {
          "@type": "Offer",
          name: tt("promotion2027.purchase.newTitle"),
          price: String(RENTAL_PROMOTION_TERMS.newMachinePriceVnd),
          priceCurrency: "VND",
          itemOffered: {
            "@type": "Product",
            name: tt("promotion2027.purchase.newTitle"),
          },
        },
        {
          "@type": "Offer",
          name: tt("promotion2027.purchase.displayTitle"),
          price: String(RENTAL_PROMOTION_TERMS.displayMachinePriceVnd),
          priceCurrency: "VND",
          itemOffered: {
            "@type": "Product",
            name: tt("promotion2027.purchase.displayTitle"),
          },
        },
      ],
    },
  };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: Locale }>;
}): Promise<Metadata> {
  const { lang } = await params;
  const dict = getTranslations(lang);
  const title = t(dict, "meta.promotion2027.title");
  const description = t(dict, "meta.promotion2027.description");

  return {
    title,
    description,
    alternates: buildAlternates(RENTAL_PROMOTION_PATH, lang),
    openGraph: buildOpenGraph({
      title,
      description,
      pathname: RENTAL_PROMOTION_PATH,
      lang,
      image: "/assets/hero-latte.jpg",
    }),
    twitter: buildTwitter({ title, description, image: "/assets/hero-latte.jpg" }),
  };
}

export default async function PromotionJanuary2027Page({
  params,
}: {
  params: Promise<{ lang: Locale }>;
}) {
  const { lang } = await params;
  const dict = getTranslations(lang);
  const tt = (key: string, fallback?: string) => t(dict, key, fallback);

  const offers = [
    {
      key: "standard",
      tag: tt("promotion2027.rental.standardTag"),
      title: tt("promotion2027.rental.standardTitle"),
      price: formatVnd(RENTAL_PROMOTION_TERMS.standardMonthlyRentVnd),
      body: tt("promotion2027.rental.standardBody"),
      featured: false,
    },
    {
      key: "epic",
      tag: tt("promotion2027.rental.epicTag"),
      title: tt("promotion2027.rental.epicTitle"),
      price: formatVnd(RENTAL_PROMOTION_TERMS.epicCoffeeCustomerMonthlyRentVnd),
      body: tt("promotion2027.rental.epicBody"),
      featured: true,
    },
  ];

  return (
    <div>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: toJsonLdScript(buildPromotionJsonLd(lang)) }}
      />

      {/* Hero */}
      <section className="border-b border-border px-5 md:px-14 pt-16 pb-16 md:pt-24 md:pb-20">
        <div className="grid grid-cols-1 max-w-[1080px] items-center gap-10 md:grid-cols-[minmax(0,1fr)_minmax(280px,380px)] md:gap-14">
          <div>
            <div className="font-mono text-[13px] tracking-[0.16em] text-orange-dark uppercase">
              {tt("promotion2027.hero.eyebrow")}
            </div>
            <h1 className="mt-[14px] mb-6 break-words font-display text-[52px] leading-[1.04] font-normal md:text-[68px]">
              {tt("promotion2027.hero.title")}
            </h1>
            <p className="max-w-[660px] text-[17px] leading-[1.8] text-body">
              {tt("promotion2027.hero.body")}
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <a
                href="#tu-van"
                className="inline-flex min-h-12 items-center justify-center rounded-full bg-ink px-7 text-[13px] font-semibold tracking-[0.08em] text-kraft uppercase transition-colors hover:bg-orange-dark"
              >
                {tt("promotion2027.hero.cta")}
              </a>
              <Link
                href={localizePath("/wholesale", lang)}
                className="font-mono text-[12px] tracking-[0.1em] text-orange-dark uppercase underline decoration-border-strong underline-offset-4 transition-colors hover:text-ink"
              >
                {tt("promotion2027.hero.secondaryCta")}
              </Link>
            </div>
          </div>
          <figure className="relative mx-auto min-w-0 w-full max-w-[420px] overflow-hidden rounded-2xl border border-border bg-kraft shadow-sm md:max-w-none">
            <Image
              src="/assets/promotions/epic-machine-rental-2027-01.webp"
              alt={tt("promotion2027.popup.imageAlt")}
              width={1200}
              height={1200}
              sizes="(max-width: 768px) 92vw, 380px"
              className="block h-auto w-full"
            />
            <figcaption className="absolute left-3 top-3 rounded-full bg-ink/85 px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-kraft backdrop-blur-sm">
              {tt("promotion2027.popup.illustrative")}
            </figcaption>
          </figure>
        </div>
      </section>

      {/* Rental offers */}
      <section className="px-5 md:px-14 py-16 md:py-20">
        <div className="max-w-[760px]">
          <div className="font-mono text-[12px] tracking-[0.16em] text-orange-dark uppercase">
            {tt("promotion2027.rental.eyebrow")}
          </div>
          <h2 className="mt-3 mb-4 font-display text-[42px] leading-[1.1] font-normal md:text-[50px]">
            {tt("promotion2027.rental.title")}
          </h2>
          <p className="text-[16px] leading-[1.8] text-body">
            {tt("promotion2027.rental.body")}
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-7 md:grid-cols-2">
          {offers.map((offer) => (
            <article
              key={offer.key}
              className={`rounded-2xl px-8 py-9 ${
                offer.featured
                  ? "bg-panel text-kraft"
                  : "border border-border bg-alt text-ink"
              }`}
            >
              <div className="font-mono text-[12px] tracking-[0.14em] text-orange uppercase">
                {offer.tag}
              </div>
              <h3 className="mt-3 font-display text-[32px] leading-[1.15] font-normal">
                {offer.title}
              </h3>
              <div className="mt-6 flex flex-wrap items-baseline gap-2">
                <span className="font-display text-[46px] leading-none font-semibold">
                  {offer.price}
                </span>
                <span
                  className={`font-mono text-[13px] tracking-[0.06em] ${
                    offer.featured ? "text-panel-body" : "text-body-muted"
                  }`}
                >
                  {tt("promotion2027.perMonth")}
                </span>
              </div>
              <p
                className={`mt-5 text-[15px] leading-[1.75] ${
                  offer.featured ? "text-panel-body" : "text-body"
                }`}
              >
                {offer.body}
              </p>
            </article>
          ))}
        </div>

        <div className="mt-8 rounded-2xl border border-border bg-kraft px-7 py-6">
          <div className="font-mono text-[11px] tracking-[0.14em] text-orange-dark uppercase">
            {tt("promotion2027.rental.termsLabel")}
          </div>
          <p className="mt-2 text-[16px] leading-[1.75] text-ink">
            {tt("promotion2027.rental.terms")
              .replace("{deposit}", formatVnd(RENTAL_PROMOTION_TERMS.depositVnd))
              .replace("{months}", String(RENTAL_PROMOTION_TERMS.contractMonths))}
          </p>
        </div>
      </section>

      {/* Purchase options */}
      <section className="border-t border-border bg-alt px-5 md:px-14 py-16 md:py-20">
        <div className="max-w-[760px]">
          <div className="font-mono text-[12px] tracking-[0.16em] text-orange-dark uppercase">
            {tt("promotion2027.purchase.eyebrow")}
          </div>
          <h2 className="mt-3 mb-4 font-display text-[42px] leading-[1.1] font-normal md:text-[50px]">
            {tt("promotion2027.purchase.title")}
          </h2>
          <p className="text-[16px] leading-[1.8] text-body">
            {tt("promotion2027.purchase.body")}
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-7 sm:grid-cols-2 lg:grid-cols-3">
          <article className="rounded-2xl border border-border bg-kraft px-8 py-9">
            <div className="font-mono text-[12px] tracking-[0.14em] text-orange-dark uppercase">
              {tt("promotion2027.purchase.newTag")}
            </div>
            <h3 className="mt-3 font-display text-[28px] leading-[1.2] font-normal">
              {tt("promotion2027.purchase.newTitle")}
            </h3>
            <div className="mt-5 font-display text-[38px] leading-none font-semibold">
              {formatVnd(RENTAL_PROMOTION_TERMS.newMachinePriceVnd)}
            </div>
          </article>

          <article className="rounded-2xl border border-border bg-kraft px-8 py-9">
            <div className="font-mono text-[12px] tracking-[0.14em] text-orange-dark uppercase">
              {tt("promotion2027.purchase.displayTag")}
            </div>
            <h3 className="mt-3 font-display text-[28px] leading-[1.2] font-normal">
              {tt("promotion2027.purchase.displayTitle")}
            </h3>
            <div className="mt-5 font-display text-[38px] leading-none font-semibold">
              {formatVnd(RENTAL_PROMOTION_TERMS.displayMachinePriceVnd)}
            </div>
          </article>

          <article className="rounded-2xl bg-panel px-8 py-9 text-kraft">
            <div className="font-mono text-[12px] tracking-[0.14em] text-orange-light uppercase">
              {tt("promotion2027.purchase.warrantyTag")}
            </div>
            <h3 className="mt-3 font-display text-[28px] leading-[1.2] font-normal">
              {tt("promotion2027.purchase.warrantyTitle")}
            </h3>
            <div className="mt-5 font-display text-[38px] leading-none font-semibold">
              {tt("promotion2027.purchase.warrantyValue")}
            </div>
          </article>
        </div>
      </section>

      {/* Consultation lead form — reuses the existing /api/wholesale lead flow. */}
      <section
        id="tu-van"
        className="grid scroll-mt-24 grid-cols-1 items-center gap-12 border-t border-border bg-panel px-5 py-20 text-kraft md:px-14 md:grid-cols-2 md:gap-[72px]"
      >
        <div>
          <div className="font-mono text-[12px] tracking-[0.14em] text-orange-light uppercase">
            {tt("promotion2027.contact.eyebrow")}
          </div>
          <h2 className="mt-3 mb-4 font-display text-[42px] leading-[1.1] font-normal md:text-[48px]">
            {tt("promotion2027.contact.title")}
          </h2>
          <p className="text-[16px] leading-[1.8] text-panel-body">
            {tt("promotion2027.contact.body")}
          </p>
          <p className="mt-5 font-mono text-[12px] leading-[1.7] tracking-[0.04em] text-panel-body">
            {tt("promotion2027.contact.notice")}
          </p>
        </div>
        <WholesaleForm submitLabel={tt("promotion2027.contact.submit")} />
      </section>
    </div>
  );
}
