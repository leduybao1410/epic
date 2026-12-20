import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations, t } from "@/i18n/locales";
import { localizePath } from "@/i18n/paths";
import type { Locale } from "@/i18n/types";
import {
  PROMOTION_INDEX_PATH,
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

function buildPromotionIndexJsonLd(lang: Locale) {
  const dict = getTranslations(lang);
  const tt = (key: string, fallback?: string) => t(dict, key, fallback);
  const indexUrl = absoluteUrl(localizePath(PROMOTION_INDEX_PATH, lang));
  const detailUrl = absoluteUrl(localizePath(RENTAL_PROMOTION_PATH, lang));

  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: tt("meta.promotionIndex.title"),
    description: tt("meta.promotionIndex.description"),
    url: indexUrl,
    inLanguage: lang,
    isPartOf: { "@type": "WebSite", "@id": SITE_WEBSITE_ID },
    about: { "@id": SITE_ORG_ID },
    mainEntity: {
      "@type": "ItemList",
      itemListElement: [
        {
          "@type": "ListItem",
          position: 1,
          name: tt("promotion2027.hero.title"),
          url: detailUrl,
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
  const title = t(dict, "meta.promotionIndex.title");
  const description = t(dict, "meta.promotionIndex.description");

  return {
    title,
    description,
    alternates: buildAlternates(PROMOTION_INDEX_PATH, lang),
    openGraph: buildOpenGraph({
      title,
      description,
      pathname: PROMOTION_INDEX_PATH,
      lang,
      image: "/assets/hero-latte.jpg",
    }),
    twitter: buildTwitter({ title, description, image: "/assets/hero-latte.jpg" }),
  };
}

export default async function PromotionIndexPage({
  params,
}: {
  params: Promise<{ lang: Locale }>;
}) {
  const { lang } = await params;
  const dict = getTranslations(lang);
  const tt = (key: string, fallback?: string) => t(dict, key, fallback);

  return (
    <div>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: toJsonLdScript(buildPromotionIndexJsonLd(lang)) }}
      />

      <section className="border-b border-border px-5 md:px-14 pt-16 pb-14 md:pt-24 md:pb-16">
        <div className="max-w-[820px]">
          <div className="font-mono text-[13px] tracking-[0.16em] text-orange-dark uppercase">
            {tt("promotionIndex.eyebrow")}
          </div>
          <h1 className="mt-[14px] mb-5 font-display text-[52px] leading-[1.04] font-normal md:text-[64px]">
            {tt("promotionIndex.title")}
          </h1>
          <p className="max-w-[640px] text-[17px] leading-[1.8] text-body">
            {tt("promotionIndex.body")}
          </p>
        </div>
      </section>

      <section className="px-5 md:px-14 py-16 md:py-20">
        <div className="max-w-[860px]">
          <article className="rounded-2xl bg-panel px-7 py-8 text-kraft md:px-10 md:py-10">
            <div className="font-mono text-[12px] tracking-[0.14em] text-orange-light uppercase">
              {tt("promotion2027.hero.eyebrow")}
            </div>
            <h2 className="mt-3 max-w-[680px] font-display text-[36px] leading-[1.12] font-normal md:text-[44px]">
              {tt("promotion2027.hero.title")}
            </h2>
            <p className="mt-4 max-w-[680px] text-[16px] leading-[1.75] text-panel-body">
              {tt("promotion2027.wholesaleTeaser.body")}
            </p>

            <div className="mt-7 grid max-w-[620px] gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-kraft/20 px-4 py-4">
                <div className="font-mono text-[10px] tracking-[0.12em] text-orange-light uppercase">
                  {tt("promotion2027.rental.standardTitle")}
                </div>
                <div className="mt-1 flex flex-wrap items-baseline gap-1.5">
                  <span className="font-display text-[30px] leading-none font-semibold">
                    {formatVnd(RENTAL_PROMOTION_TERMS.standardMonthlyRentVnd)}
                  </span>
                  <span className="font-mono text-[12px] text-panel-body">
                    {tt("promotion2027.perMonth")}
                  </span>
                </div>
              </div>
              <div className="rounded-xl border border-orange px-4 py-4">
                <div className="font-mono text-[10px] tracking-[0.12em] text-orange-light uppercase">
                  {tt("promotion2027.rental.epicTitle")}
                </div>
                <div className="mt-1 flex flex-wrap items-baseline gap-1.5">
                  <span className="font-display text-[30px] leading-none font-semibold">
                    {formatVnd(RENTAL_PROMOTION_TERMS.epicCoffeeCustomerMonthlyRentVnd)}
                  </span>
                  <span className="font-mono text-[12px] text-panel-body">
                    {tt("promotion2027.perMonth")}
                  </span>
                </div>
              </div>
            </div>

            <Link
              href={localizePath(RENTAL_PROMOTION_PATH, lang)}
              className="mt-8 inline-flex min-h-12 items-center justify-center rounded-full bg-orange px-7 text-[13px] font-semibold tracking-[0.08em] text-white uppercase transition-colors hover:bg-orange-dark"
            >
              {tt("promotionIndex.detailCta")}
            </Link>
          </article>
        </div>
      </section>
    </div>
  );
}
