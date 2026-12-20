import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { services } from "@/lib/data";
import { RENTAL_PROMOTION_PATH } from "@/lib/promotion-2027";
import { WholesaleForm } from "@/components/WholesaleForm";
import { FaqSection } from "@/components/FaqSection";
import { loadFaqCatalog } from "@/lib/support-faq-source";
import { faqGroupItems } from "@/lib/support-faq-context";
import { getTranslations, t } from "@/i18n/locales";
import { localizePath } from "@/i18n/paths";
import type { Locale } from "@/i18n/types";
import { absoluteUrl, buildAlternates, buildOpenGraph, buildTwitter, toJsonLdScript, SITE_ORG_ID } from "@/lib/seo";

/** OfferCatalog of the B2B services rendered below — wholesale supply, custom
 *  roasting, private-label OEM, café set-up, machine service and cupping. An
 *  answer engine can then answer "does this roaster do private label?" from
 *  structured facts, with every Service linked back to the canonical
 *  Organization @id. Descriptions come from the same dictionary keys the
 *  cards display, so markup and page copy can't drift. */
function buildServicesJsonLd(lang: Locale) {
  const dict = getTranslations(lang);
  const tt = (key: string, fallback?: string) => t(dict, key, fallback);
  const url = absoluteUrl(localizePath("/wholesale", lang));

  return {
    "@context": "https://schema.org",
    "@type": "OfferCatalog",
    name: tt("meta.wholesale.title"),
    url,
    provider: { "@id": SITE_ORG_ID },
    itemListElement: services.map((service) => ({
      "@type": "Offer",
      itemOffered: {
        "@type": "Service",
        name: tt(`wholesale.services.${service.id}.title`),
        description: tt(`wholesale.services.${service.id}.body`),
        serviceType: tt(`wholesale.services.${service.id}.tag`),
        provider: { "@id": SITE_ORG_ID },
        areaServed: { "@type": "Country", name: "Việt Nam" },
        url,
      },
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
  const title = t(dict, "meta.wholesale.title");
  const description = t(dict, "meta.wholesale.description");

  return {
    title,
    description,
    alternates: buildAlternates("/wholesale", lang),
    openGraph: buildOpenGraph({ title, description, pathname: "/wholesale", lang, image: "/assets/roaster-passion.jpg" }),
    twitter: buildTwitter({ title, description, image: "/assets/roaster-passion.jpg" }),
  };
}

export default async function WholesalePage({
  params,
}: {
  params: Promise<{ lang: Locale }>;
}) {
  const { lang } = await params;
  const dict = getTranslations(lang);
  const faq = await loadFaqCatalog(lang);
  const tt = (key: string, fallback?: string) => t(dict, key, fallback);

  return (
    <div>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: toJsonLdScript(buildServicesJsonLd(lang)) }}
      />
      {/* Hero */}
      <div className="grid grid-cols-1 items-stretch md:grid-cols-2">
        <div className="flex flex-col justify-center px-5 md:px-14 py-24">
          <div className="font-mono text-[13px] tracking-[0.16em] text-orange-dark uppercase">
            {tt("wholesale.hero.eyebrow")}
          </div>
          <h1 className="mt-[14px] mb-5 font-display text-[64px] leading-[1.02] font-normal">
            {tt("wholesale.hero.title")}
          </h1>
          <p className="max-w-[480px] text-[17px] leading-[1.7] text-body">
            {tt("wholesale.hero.body")}
          </p>
        </div>
        <div className="relative min-h-[480px]">
          <Image
            src="/assets/roaster-passion.jpg"
            alt="Roastery"
            fill
            className="object-cover"
            style={{ objectPosition: "center 80%" }}
          />
        </div>
      </div>

      {/* January 2027 automatic-machine promotion entry point */}
      <div className="px-5 md:px-14 pt-8 md:pt-10">
        <div className="flex flex-col gap-6 rounded-2xl bg-panel px-7 py-8 text-kraft md:flex-row md:items-center md:justify-between md:px-9 md:py-9">
          <div className="max-w-[680px]">
            <div className="font-mono text-[12px] tracking-[0.14em] text-orange-light uppercase">
              {tt("promotion2027.wholesaleTeaser.eyebrow")}
            </div>
            <h2 className="mt-2 font-display text-[32px] leading-[1.15] font-normal">
              {tt("promotion2027.wholesaleTeaser.title")}
            </h2>
            <p className="mt-2 text-[15px] leading-[1.7] text-panel-body">
              {tt("promotion2027.wholesaleTeaser.body")}
            </p>
          </div>
          <Link
            href={localizePath(RENTAL_PROMOTION_PATH, lang)}
            className="inline-flex min-h-12 shrink-0 items-center justify-center rounded-full bg-orange px-6 text-center text-[13px] font-semibold tracking-[0.08em] text-white uppercase transition-colors hover:bg-orange-dark"
          >
            {tt("promotion2027.wholesaleTeaser.cta")}
          </Link>
        </div>
      </div>

      {/* Services */}
      <div className="grid grid-cols-1 gap-7 px-5 md:px-14 py-20 sm:grid-cols-2 md:grid-cols-3">
        {services.map((s) => (
          <div key={s.id} className="rounded-2xl bg-alt px-8 py-9">
            <div className="font-mono text-[12px] tracking-[0.12em] text-orange">
              {s.no} / {tt(`wholesale.services.${s.id}.tag`)}
            </div>
            <h3 className="mt-3 mb-[10px] font-display text-[30px] font-normal">
              {tt(`wholesale.services.${s.id}.title`)}
            </h3>
            <p className="text-[15px] leading-[1.7] text-body-muted">
              {tt(`wholesale.services.${s.id}.body`)}
            </p>
          </div>
        ))}
      </div>

      {/* Contact band */}
      <div className="grid grid-cols-1 items-center gap-12 bg-panel px-5 md:px-14 py-20 text-kraft md:grid-cols-2 md:gap-[72px]">
        <div>
          <h2 className="mb-4 font-display text-[46px] leading-[1.1] font-normal">
            {tt("wholesale.contact.title")}
          </h2>
          <p className="text-[16px] leading-[1.8] text-panel-body">
            {tt("wholesale.contact.body")}
          </p>
        </div>
        <WholesaleForm />
      </div>

      {/* FAQ — answers the commercial questions (minimums, OEM, training,
          coverage) that a B2B buyer or an AI answer engine asks first. */}
      <FaqSection
        eyebrow={tt("faq.eyebrow")}
        title={tt("faq.title")}
        items={faqGroupItems(faq, "wholesale")}
      />
    </div>
  );
}
