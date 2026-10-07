import type { Metadata, Viewport } from "next";
import { permanentRedirect } from "next/navigation";
import Script from "next/script";
import { Fraunces, Inter, JetBrains_Mono } from "next/font/google";
import { SpeedInsights } from "@vercel/speed-insights/next";
import "../globals.css";
import {
  DEFAULT_LOCALE,
  SUPPORTED_LOCALES,
  getLocaleDirection,
  isSupportedLocale,
} from "@/i18n/paths";
import { getTranslations } from "@/i18n/locales";
import { LocaleProvider } from "@/context/LocaleContext";
import { AuthProvider } from "@/context/AuthContext";
import { CartProvider } from "@/components/CartContext";
import { NavBar } from "@/components/NavBar";
import { CartSidebar } from "@/components/CartSidebar";
import { Footer } from "@/components/Footer";
import { HashScroll } from "@/components/HashScroll";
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
import { AttributionCapture } from "@/components/AttributionCapture";
import { CoffeeMonthPromotionModal } from "@/components/CoffeeMonthPromotionModal";
import GoogleCustomerReviewsWidget from "@/components/GoogleCustomerReviewsWidget";

// V2 "Craft Editorial" direction: an editorial display serif (Fraunces, with
// its optical-size axis) for headings, Inter for UI/body copy, JetBrains Mono
// for numerals/labels. Replaces the all-Inter "Minimal Modern" pairing.
// -----
// Performance-tuned (see PAGESPEED_PLAN.md): only the weights actually used in
// the UI are loaded, and only the fonts the hero's first paint depends on are
// preloaded. Every loaded face is a separate render-blocking request, and on
// the long mobile homepage that was one of the biggest remaining costs.
//   - Fraunces: 400 (headings) + 600 (the hero H1 and a few display numerals).
//   - Inter: 400 + 500 + 600 (body, and the few font-medium/semibold UI bits).
//   - JetBrains Mono: 400 + 600 (labels/mono numerals), NOT preloaded — it's
//     used only below the fold (footer, eyebrow labels), so it can stream in
//     after first paint instead of competing with the LCP hero.
// `latin-ext` is deliberately NOT requested: none of the supported locales
// (en/vi/hi/ja/ko/ru/zh) uses Latin Extended, and its Inter file alone was
// ~85KB of high-priority preload. CJK and Devanagari are likewise not loaded
// — a full Noto set is multiple MB and would wreck mobile performance. Those
// scripts fall back to the reader's own system fonts (see globals.css).
const fraunces = Fraunces({
  variable: "--font-serif",
  subsets: ["latin", "vietnamese"],
  weight: ["400", "600"],
  display: "swap",
  preload: true,
});

const interSans = Inter({
  variable: "--font-sans",
  subsets: ["latin", "cyrillic", "vietnamese"],
  weight: ["400", "500", "600"],
  display: "swap",
  preload: true,
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-mono",
  subsets: ["latin", "cyrillic", "vietnamese"],
  weight: ["400", "600"],
  display: "swap",
  // Not preloaded: mono is used only below the fold (labels, footer), so it
  // must not sit in the first-paint queue next to the hero.
  preload: false,
});

/**
 * Origins the critical path touches. `admin.epicroastery.coffee` serves every
 * product/news image (allowlisted in next.config.ts) — Lighthouse measured
 * ~310ms of wasted LCP time waiting on its connection, so establish it in the
 * <head> before the hero's image request fires. Hand-rolled <link> tags are
 * deliberate: `next/font` already emits its own font preloads, and these are
 * external origins React 19 can't infer.
 */
function ResourceHints({ mediaHost }: { mediaHost: string | null }) {
  if (!mediaHost) return null;
  return (
    <>
      <link rel="preconnect" href={mediaHost} crossOrigin="" />
      <link rel="dns-prefetch" href={mediaHost} />
    </>
  );
}

const DEFAULT_DESCRIPTION =
  "EPIC Coffee Roaster roasts specialty coffee in Saigon, welcomes guests at its District 3 café, and supplies coffee and roasting services to businesses across Vietnam.";

// Site-wide fallback metadata — every route under [lang] overrides title +
// description (and adds canonical/hreflang/OG) via its own generateMetadata,
// so this only surfaces for a route that has none. `template` is what turns
// each page's short title ("Our Coffee") into the full "Our Coffee — Epic
// Coffee Roaster".
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: `${SITE_NAME} — Specialty Coffee, Roasted in Sài Gòn`,
    template: `%s — ${SITE_NAME}`,
  },
  description: DEFAULT_DESCRIPTION,
  verification: {
    google: "bhzt4nN_NZJM-meTwHe46RjV7fms2IxAOxkGVDU01xc",
  },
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
  themeColor: "#1a1512",
};

// Site-wide Organization entity — gives search engines a canonical brand
// name/logo/social-profile record (Knowledge Panel eligible), independent
// of the per-page Product/LocalBusiness structured data added elsewhere.
// Also carries the business-wide merchant return policy (Google recommends
// nesting it under Organization in addition to each product Offer), pointing
// at the localized /returns policy page. The JSON-LD is built per-locale so
// the return link matches the language the visitor is reading.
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
    logo: `${SITE_URL}/assets/logo.webp`,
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

export function generateStaticParams() {
  return SUPPORTED_LOCALES.map((lang) => ({ lang }));
}

/**
 * Root layout, nested under [lang] (see the Next i18n guide: "the root layout
 * can also be nested in the new folder, e.g. app/[lang]/layout.js"). Every
 * route lives under `/:lang`, so this is the top-most layout and owns
 * <html>/<body>.
 *
 * The locale comes from the route param, not from reading a proxy-set
 * `x-locale` header via `headers()`. That matters for performance: calling
 * `headers()` opts the whole tree into dynamic rendering, which made every
 * request re-render on the server and blocked edge caching (the homepage
 * served `cache-control: private, no-cache` / `x-vercel-cache: MISS` and
 * 2–4s TTFB). With the locale read from params instead, static routes — the
 * homepage included — can be prerendered and served from the CDN/ISR cache.
 */
export default async function RootLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ lang: string }>;
}) {
  const { lang } = await params;

  // An unsupported /:lang segment always folds to the default locale at the
  // same path — deterministic, so it's a redirect rather than a 404.
  if (!isSupportedLocale(lang)) {
    permanentRedirect(`/${DEFAULT_LOCALE}`);
  }

  const translations = getTranslations(lang);

  // Where the shop's own media lives (WC_URL) — every product/news photo is
  // served from here. Only preconnect when it's a real remote origin (skip in
  // local dev where it may be unset).
  const mediaHost = (() => {
    try {
      return process.env.WC_URL ? new URL(process.env.WC_URL).origin : null;
    } catch {
      return null;
    }
  })();

  return (
    <html
      lang={lang}
      dir={getLocaleDirection(lang)}
      className={`${fraunces.variable} ${interSans.variable} ${jetbrainsMono.variable}`}
    >
      <head>
        <ResourceHints mediaHost={mediaHost} />
      </head>
      <body className="min-h-screen bg-kraft font-sans text-ink antialiased">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: toJsonLdScript(buildOrganizationJsonLd(lang)) }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: toJsonLdScript(buildWebSiteJsonLd()) }}
        />
        <LocaleProvider locale={lang} translations={translations}>
          <AttributionCapture />
          <CoffeeMonthPromotionModal locale={lang} />
          <AuthProvider>
            <CartProvider>
              <NavBar />
              <HashScroll />
              {children}
              <Footer />
              <CartSidebar />
            </CartProvider>
          </AuthProvider>
        </LocaleProvider>
        <GoogleAnalytics />
        <GoogleCustomerReviewsWidget />
        <SpeedInsights />
        {/* Subscribe-with-Google publisher SDK — only powers the
            PreferredSourceButton in the footer/article pages, never anything
            above the fold. `lazyOnload` keeps its ~120KB off the critical
            path (it loads once the browser is idle) while still being ready
            by the time a visitor could click the button. */}
        <Script src="https://news.google.com/swg/js/v1/publisher.js" strategy="lazyOnload" />
      </body>
    </html>
  );
}
