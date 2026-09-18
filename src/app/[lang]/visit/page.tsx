import type { Metadata } from "next";
import Image from "next/image";
import { hours } from "@/lib/data";
import { getTranslations, t } from "@/i18n/locales";
import { localizePath } from "@/i18n/paths";
import type { Locale } from "@/i18n/types";
import { absoluteUrl, buildAlternates, buildOpenGraph, buildTwitter, SITE_NAME } from "@/lib/seo";
import { PostServicesFooter } from "@/components/PostServicesFooter";
import { FaqSection } from "@/components/FaqSection";
import { WholesaleForm } from "@/components/WholesaleForm";

// Single source of truth for the café's postal address — feeds both the
// JSON-LD block below and the Google Maps embed/directions link, so all
// three can never drift apart.
const CAFE_ADDRESS =
  "49 Ngô Thời Nhiệm, Phường Võ Thị Sáu, Quận 3, Thành phố Hồ Chí Minh";

// Keyless Google Maps embed (maps?q=...&output=embed) — no Maps
// JavaScript/Embed API key required, unlike the maps/embed/v1 endpoint.
const MAP_EMBED_SRC = `https://www.google.com/maps?q=${encodeURIComponent(
  CAFE_ADDRESS
)}&output=embed`;
const MAP_DIRECTIONS_URL = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
  CAFE_ADDRESS
)}`;

const ROASTERY_ADDRESS = "54/8 Ao Đôi, Bình Hưng Hòa, Hồ Chí Minh";
const ROASTERY_DIRECTIONS_URL = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
  ROASTERY_ADDRESS
)}`;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: Locale }>;
}): Promise<Metadata> {
  const { lang } = await params;
  const dict = getTranslations(lang);
  const title = t(dict, "meta.visit.title");
  const description = t(dict, "meta.visit.description");

  return {
    title,
    description,
    alternates: buildAlternates("/visit", lang),
    openGraph: buildOpenGraph({ title, description, pathname: "/visit", lang, image: "/assets/patio.jpg" }),
    twitter: buildTwitter({ title, description, image: "/assets/patio.jpg" }),
  };
}

// CafeOrCoffeeShop entity for the physical café — the NAP block below (name,
// address, hours) mirrors what's printed on the page itself, so the two
// never drift apart. Every day of the week is given the standard 7:00–22:30
// hours[] carries for weekday/weekend alike; the shorter public-holiday
// hours (8:00–22:00) aren't date-specific enough to encode here without a
// separate specialOpeningHoursSpecification per holiday date.
function buildLocalBusinessJsonLd(lang: Locale) {
  return {
    "@context": "https://schema.org",
    "@type": "CafeOrCoffeeShop",
    name: SITE_NAME,
    image: absoluteUrl("/assets/patio.jpg"),
    url: absoluteUrl(localizePath("/visit", lang)),
    address: {
      "@type": "PostalAddress",
      streetAddress: "49 Ngô Thời Nhiệm",
      addressLocality: "Phường Võ Thị Sáu, Quận 3",
      addressRegion: "Thành phố Hồ Chí Minh",
      addressCountry: "VN",
    },
    openingHoursSpecification: [
      {
        "@type": "OpeningHoursSpecification",
        dayOfWeek: [
          "Monday",
          "Tuesday",
          "Wednesday",
          "Thursday",
          "Friday",
          "Saturday",
          "Sunday",
        ],
        opens: "07:00",
        closes: "22:30",
      },
    ],
    sameAs: ["https://www.instagram.com/epiccoffeeroaster/"],
  };
}

export default async function VisitPage({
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
        dangerouslySetInnerHTML={{ __html: JSON.stringify(buildLocalBusinessJsonLd(lang)) }}
      />
      {/* Hero */}
      <div className="relative h-[520px]">
        <Image
          src="/assets/patio.jpg"
          alt="Café patio"
          fill
          priority
          className="object-cover"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(180deg, rgba(10,10,10,0.3), rgba(10,10,10,0.7))",
          }}
        />
        <div className="absolute bottom-14 left-14 text-kraft">
          <div className="mb-4 font-mono text-[13px] tracking-[0.2em] text-orange-light uppercase">
            {tt("visit.hero.eyebrow")}
          </div>
          <h1 className="font-display text-[76px] leading-[1.0] font-normal">
            {tt("visit.hero.title")}
          </h1>
        </div>
      </div>

      {/* Address + map */}
      <div className="grid grid-cols-1 gap-12 px-14 py-20 md:grid-cols-2 md:gap-[72px]">
        <div>
          <div className="font-mono text-[13px] tracking-[0.16em] text-orange-dark uppercase">
            {tt("visit.address.eyebrow")}
          </div>
          <h2 className="mt-3 mb-[26px] font-display text-[40px] leading-[1.15] font-normal">
            49 Ngô Thời Nhiệm,
            <br />
            Phường Võ Thị Sáu, Quận 3.
          </h2>
          <div className="border-t border-border">
            {hours.map((h) => (
              <div
                key={h.id}
                className="flex justify-between border-b border-border py-[14px] text-[16px]"
              >
                <span>{tt(`visit.hours.${h.id}`)}</span>
                <span className="font-mono text-body-muted">{h.time}</span>
              </div>
            ))}
          </div>
          <div className="mt-[30px] flex gap-7 font-mono text-[13px] text-body-muted">
            <span>@epiccoffeeroaster</span>
            <span>epiccoffee.com.vn</span>
          </div>
        </div>
        <div>
          <div className="h-[300px] overflow-hidden rounded-2xl border border-border-strong bg-alt">
            <iframe
              src={MAP_EMBED_SRC}
              title={tt("visit.map.title", "Map to the café")}
              width="100%"
              height="100%"
              style={{ border: 0 }}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              allowFullScreen
            />
          </div>
          <a
            href={MAP_DIRECTIONS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 inline-block font-mono text-[13px] tracking-[0.06em] text-orange-dark uppercase hover:underline"
          >
            {tt("visit.directions", "Get directions →")}
          </a>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <div className="relative aspect-[4/3] overflow-hidden rounded-2xl">
              <Image
                src="/assets/lounge.jpg"
                alt="Lounge"
                fill
                className="object-cover"
              />
            </div>
            <div className="relative aspect-[4/3] overflow-hidden rounded-2xl">
              <Image
                src="/assets/bar-counter.jpg"
                alt="Bar counter"
                fill
                className="object-cover"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Contact form + roastery info */}
      <div className="grid grid-cols-1 items-start gap-12 bg-panel px-14 py-20 text-kraft md:grid-cols-2 md:gap-[72px]">
        <div>
          <h2 className="mb-4 font-display text-[46px] leading-[1.1] font-normal">
            {tt("wholesale.contact.title")}
          </h2>
          <p className="text-[16px] leading-[1.8] text-panel-body">
            {tt("wholesale.contact.body")}
          </p>
          <div className="mt-12 border-t border-panel-border pt-8">
            <div className="font-mono text-[12px] tracking-[0.14em] text-orange-light uppercase">
              {tt("visit.roastery.eyebrow")}
            </div>
            <a
              href={ROASTERY_DIRECTIONS_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 block text-[16px] leading-[1.6] text-kraft transition-colors hover:text-orange-light"
            >
              {tt("visit.roastery.address")}
            </a>
            <div className="mt-2 font-mono text-[14px] text-panel-body">
              {tt("visit.roastery.phone")}
            </div>
          </div>
          <PostServicesFooter dict={dict} />
        </div>
        <WholesaleForm />
      </div>

      {/* FAQ — hours, location and "can I buy beans?" in answer-first form,
          with the matching FAQPage structured data. */}
      <FaqSection
        eyebrow={tt("faq.eyebrow")}
        title={tt("faq.title")}
        items={dict.faq.visit.items}
      />
    </div>
  );
}
