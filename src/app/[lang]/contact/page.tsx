import type { Metadata } from "next";
import Image from "next/image";
import { ContactForm } from "@/components/ContactForm";
import { FaqSection } from "@/components/FaqSection";
import { loadFaqCatalog } from "@/lib/support-faq-source";
import { faqGroupItems } from "@/lib/support-faq-context";
import { PostServicesFooter } from "@/components/PostServicesFooter";
import { getTranslations, t } from "@/i18n/locales";
import { localizePath } from "@/i18n/paths";
import type { Locale } from "@/i18n/types";
import {
  absoluteUrl,
  buildAlternates,
  buildOpenGraph,
  buildTwitter,
  toJsonLdScript,
  SITE_ADDRESS,
  SITE_NAME,
  SITE_ORG_ID,
  SITE_PHONE,
  ROASTERY_ADDRESS,
} from "@/lib/seo";

/**
 * schema.org ContactPage for the page itself, pointing at the canonical
 * Organization @id and its two physical places — so an answer engine can
 * answer "how do I contact Epic Coffee Roaster?" from structured facts, not
 * by scraping the form.
 */
function buildContactJsonLd(lang: Locale) {
  return {
    "@context": "https://schema.org",
    "@type": "ContactPage",
    name: SITE_NAME,
    url: absoluteUrl(localizePath("/contact", lang)),
    mainEntity: {
      "@id": SITE_ORG_ID,
      "@type": "Organization",
      name: SITE_NAME,
      telephone: SITE_PHONE,
      contactPoint: [
        {
          "@type": "ContactPoint",
          contactType: "customer service",
          telephone: SITE_PHONE,
          areaServed: "VN",
          availableLanguage: ["vi", "en"],
        },
      ],
      location: [
        { "@type": "Place", name: "Café", address: { "@type": "PostalAddress", ...SITE_ADDRESS } },
        { "@type": "Place", name: "Roastery", address: { "@type": "PostalAddress", ...ROASTERY_ADDRESS } },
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
  const title = t(dict, "meta.contact.title");
  const description = t(dict, "meta.contact.description");

  return {
    title,
    description,
    alternates: buildAlternates("/contact", lang),
    openGraph: buildOpenGraph({ title, description, pathname: "/contact", lang, image: "/assets/bar-counter.jpg" }),
    twitter: buildTwitter({ title, description, image: "/assets/bar-counter.jpg" }),
  };
}

export default async function ContactPage({
  params,
}: {
  params: Promise<{ lang: Locale }>;
}) {
  const { lang } = await params;
  const dict = getTranslations(lang);
  const faq = await loadFaqCatalog(lang);
  const tt = (key: string, fallback?: string) => t(dict, key, fallback);

  const cafeAddress = `${SITE_ADDRESS.streetAddress}, ${SITE_ADDRESS.addressLocality}, ${SITE_ADDRESS.addressRegion}`;
  const roasteryAddress = `${ROASTERY_ADDRESS.streetAddress}, ${ROASTERY_ADDRESS.addressLocality}, ${ROASTERY_ADDRESS.addressRegion}`;

  return (
    <div>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: toJsonLdScript(buildContactJsonLd(lang)) }}
      />
      {/* Hero */}
      <div className="relative h-[420px]">
        <Image
          src="/assets/bar-counter.jpg"
          alt="Epic Coffee Roaster bar"
          fill
          loading="eager"
          fetchPriority="high"
          className="object-cover"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(180deg, rgba(10,10,10,0.35), rgba(10,10,10,0.75))",
          }}
        />
        <div className="absolute bottom-14 left-14 max-w-[640px] text-kraft">
          <div className="mb-4 font-mono text-[13px] tracking-[0.2em] text-orange-light uppercase">
            {tt("contact.hero.eyebrow")}
          </div>
          <h1 className="font-display text-[64px] leading-[1.02] font-normal">
            {tt("contact.hero.title")}
          </h1>
        </div>
      </div>

      {/* Intro + form */}
      <div className="grid grid-cols-1 items-start gap-12 px-5 md:px-14 py-20 md:grid-cols-2 md:gap-[72px]">
        <div>
          <h2 className="mb-4 font-display text-[46px] leading-[1.1] font-normal">
            {tt("contact.intro.title")}
          </h2>
          <p className="max-w-[520px] text-[16px] leading-[1.8] text-body">
            {tt("contact.intro.body")}
          </p>

          <div className="mt-10 flex flex-col gap-6 border-t border-border pt-8">
            <div>
              <div className="font-mono text-[12px] tracking-[0.14em] text-orange-dark uppercase">
                {tt("contact.details.cafeLabel")}
              </div>
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(cafeAddress)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 block text-[16px] leading-[1.6] text-body transition-colors hover:text-orange"
              >
                {cafeAddress}
              </a>
            </div>
            <div>
              <div className="font-mono text-[12px] tracking-[0.14em] text-orange-dark uppercase">
                {tt("contact.details.roasteryLabel")}
              </div>
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(roasteryAddress)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 block text-[16px] leading-[1.6] text-body transition-colors hover:text-orange"
              >
                {roasteryAddress}
              </a>
            </div>
            <div>
              <div className="font-mono text-[12px] tracking-[0.14em] text-orange-dark uppercase">
                {tt("contact.details.phoneLabel")}
              </div>
              <a
                href={`tel:${SITE_PHONE.replace(/[^+\d]/g, "")}`}
                className="mt-2 block font-mono text-[15px] text-body transition-colors hover:text-orange"
              >
                {SITE_PHONE}
              </a>
            </div>
          </div>

          <PostServicesFooter dict={dict} />
        </div>

        {/* #tu-van-truc-tiep is the QR target printed on the wholesale leaflet
            — a scan jumps straight to the form, on every breakpoint. */}
        <div id="tu-van-truc-tiep" className="scroll-mt-24">
          <ContactForm />
        </div>
      </div>

      {/* FAQ — how to reach the team, direct consultations and wholesale. */}
      <FaqSection
        eyebrow={tt("faq.eyebrow")}
        title={tt("faq.title")}
        items={faqGroupItems(faq, "contact")}
      />
    </div>
  );
}
