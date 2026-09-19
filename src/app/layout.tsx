import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import Script from "next/script";
import { Inter, JetBrains_Mono } from "next/font/google";
import { SpeedInsights } from "@vercel/speed-insights/next";
import "./globals.css";
import { DEFAULT_LOCALE, SUPPORTED_LOCALES, getLocaleDirection, isSupportedLocale } from "@/i18n/paths";
import type { Locale } from "@/i18n/types";
import {
  SITE_URL,
  SITE_NAME,
  SITE_ORG_ID,
  SITE_WEBSITE_ID,
  SITE_SAME_AS,
  SITE_ADDRESS,
  SITE_PHONE,
  SITE_FOUNDING_DATE,
  SITE_KNOWS_ABOUT,
  toJsonLdScript,
} from "@/lib/seo";
import { GoogleAnalytics } from "@/components/GoogleAnalytics";

// Minimal Modern direction: one grotesk sans for display + body copy,
// one mono for numerals/labels — replaces the old Cormorant/Archivo/Space
// Mono trio from the "Warm Editorial" direction.
// Cyrillic + Latin-Extended cover the `ru` locale (and accented Latin in the
// others); CJK and Devanagari are intentionally NOT loaded as webfonts — a
// full Noto SC/JP/KR/Devanagari set is multiple MB and would wreck mobile
// performance. Those scripts fall back to the reader's own system fonts via
// the stacks in globals.css.
const inter = Inter({
  variable: "--font-display",
  subsets: ["latin", "latin-ext", "cyrillic"],
  weight: ["400", "500", "600", "700"],
});

const interSans = Inter({
  variable: "--font-sans",
  subsets: ["latin", "latin-ext", "cyrillic"],
  weight: ["400", "500", "600", "700"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-mono",
  subsets: ["latin", "cyrillic"],
  weight: ["400", "500", "700"],
});

const DEFAULT_DESCRIPTION =
  "A single specialty roastery, a robusta farm in Đà Lạt, and a neighbourhood café on Ngô Thời Nhiệm — all three, real.";

// Site-wide fallback metadata — every route under [lang] overrides title +
// description (and adds canonical/hreflang/OG) via its own generateMetadata,
// so this only surfaces for a route that has none (e.g. a raw 404 outside
// [lang]/not-found.tsx). `template` is what turns each page's short title
// ("Our Coffee") into the full "Our Coffee — Epic Coffee Roaster".
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: `${SITE_NAME} — Specialty Coffee, Roasted in Sài Gòn`,
    template: `%s — ${SITE_NAME}`,
  },
  description: DEFAULT_DESCRIPTION,
  openGraph: {
    siteName: SITE_NAME,
    type: "website",
    locale: "en_US",
    images: [{ url: "/assets/hero-latte.jpg", width: 1200, height: 630 }],
  },
  twitter: {
    card: "summary_large_image",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true },
  },
  icons: {
    icon: [
      { url: "/favicon-16x16.png", sizes: "16x16", type: "image/png" },
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/favicon.ico", sizes: "any" },
    ],
    apple: [
      { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
  manifest: "/site.webmanifest",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#121212",
};

// Site-wide Organization entity — gives search engines a canonical brand
// name/logo/social-profile record (Knowledge Panel eligible), independent
// of the per-page Product/LocalBusiness structured data added elsewhere.
// Also carries the business-wide merchant return policy (Google recommends
// nesting it under Organization in addition to each product Offer), pointing
// at the localized /returns policy page. The JSON-LD is built per-request so
// the return link matches the locale the visitor is actually reading.
//
// Enriched for generative engines: a stable @id, postal address, contact
// point, founding date, areaServed and knowsAbout give AI answer engines the
// disambiguating facts they need to confidently name and cite the business
// (rather than a same-named roaster elsewhere). `knowsAbout` is the topical
// authority signal; `sameAs` is how the entity is cross-checked against the
// brand's own external profiles.
function buildOrganizationJsonLd(locale: string) {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": SITE_ORG_ID,
    name: SITE_NAME,
    legalName: SITE_NAME,
    url: SITE_URL,
    logo: `${SITE_URL}/assets/logo.png`,
    image: `${SITE_URL}/assets/hero-latte.jpg`,
    description: DEFAULT_DESCRIPTION,
    slogan: "Doing better, each day.",
    foundingDate: SITE_FOUNDING_DATE,
    address: {
      "@type": "PostalAddress",
      ...SITE_ADDRESS,
    },
    areaServed: { "@type": "Country", name: "Việt Nam" },
    contactPoint: [
      {
        "@type": "ContactPoint",
        telephone: SITE_PHONE,
        contactType: "customer service",
        areaServed: "VN",
        availableLanguage: SUPPORTED_LOCALES,
      },
    ],
    knowsAbout: SITE_KNOWS_ABOUT,
    sameAs: SITE_SAME_AS,
    hasMerchantReturnPolicy: {
      "@type": "MerchantReturnPolicy",
      applicableCountry: "VN",
      returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow",
      merchantReturnDays: 7,
      returnMethod: "https://schema.org/ReturnByMail",
      returnFees: "https://schema.org/FreeReturn",
      merchantReturnLink: `${SITE_URL}/${locale}/returns`,
    },
  };
}

/** WebSite node — names the site itself (distinct from the Organization) and
 *  links it back to the canonical Organization @id, so engines have a single
 *  connected graph: Site → publisher → Organization. Declares both locales so
 *  the bilingual /en and /vi trees are understood as one site. */
function buildWebSiteJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": SITE_WEBSITE_ID,
    name: SITE_NAME,
    url: SITE_URL,
    inLanguage: SUPPORTED_LOCALES,
    publisher: { "@id": SITE_ORG_ID },
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Set by src/proxy.ts once the request resolves to a /:lang-prefixed path —
  // the [lang] segment where locale is authoritative is a child of this
  // layout, so <html lang> reads it back via a header instead of params.
  const headerList = await headers();
  const headerLocale = headerList.get("x-locale");
  const locale: Locale = isSupportedLocale(headerLocale) ? headerLocale : DEFAULT_LOCALE;

  return (
    <html
      lang={locale}
      dir={getLocaleDirection(locale)}
      className={`${inter.variable} ${interSans.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-screen bg-kraft font-sans text-ink antialiased">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: toJsonLdScript(buildOrganizationJsonLd(locale)) }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: toJsonLdScript(buildWebSiteJsonLd()) }}
        />
        {children}
        <GoogleAnalytics />
        <SpeedInsights />
        <Script src="https://news.google.com/swg/js/v1/publisher.js" strategy="afterInteractive" />
      </body>
    </html>
  );
}
