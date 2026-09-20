import type { Metadata } from "next";
import { DEFAULT_LOCALE, SUPPORTED_LOCALES, getLocaleMeta, localizePath } from "@/i18n/paths";
import type { Locale } from "@/i18n/types";

/** Single source of truth for the live production domain — used to build
 *  absolute URLs for canonical/hreflang tags, Open Graph, and the sitemap.
 *  Update here if the site ever moves domains. */
export const SITE_URL = "https://www.epicroastery.coffee";
export const SITE_NAME = "Epic Coffee Roaster";

/** Stable @id for the Organization entity — lets other nodes (WebSite,
 *  Article publisher, LocalBusiness) reference the exact same entity instead
 *  of re-declaring a look-alike. AI answer engines resolve entities by these
 *  cross-references, so one canonical id beats five name/url repeats. */
export const SITE_ORG_ID = `${SITE_URL}/#organization`;
export const SITE_WEBSITE_ID = `${SITE_URL}/#website`;

/** Every verified external profile for the brand. Machine-readable `sameAs`
 *  is one of the strongest entity-disambiguation signals: it is how an LLM
 *  (or Google's Knowledge Graph) confirms that the "Epic Coffee Roaster" on
 *  this site, on Instagram and in local directories are the same business
 *  rather than unrelated same-named ones. Add new profiles here as they're
 *  created so every JSON-LD block stays in sync. */
export const SITE_SAME_AS = ["https://www.instagram.com/epiccoffeeroaster/"];

/** Public café address — single source of truth, mirrored by the LocalBusiness
 *  JSON-LD on /visit and the Organization address in the root layout. Keep in
 *  sync with the visible NAP block, or AI answers can surface conflicting
 *  facts. */
export const SITE_ADDRESS = {
  streetAddress: "49 Ngô Thời Nhiệm",
  addressLocality: "Phường Võ Thị Sáu, Quận 3",
  addressRegion: "Thành phố Hồ Chí Minh",
  addressCountry: "VN",
} as const;

export const SITE_PHONE = "+84-528-390-442";
export const SITE_FOUNDING_DATE = "2014";

/** Café coordinates — single source for the /visit LocalBusiness `geo` and the
 *  public /store API, so the two can never disagree about where the café is.
 *  Taken from the Google Maps place pin. */
export const CAFE_GEO = { latitude: 10.7787483, longitude: 106.6856555 } as const;

/** The working roastery's postal address + coordinates (Bình Hưng Hòa) —
 *  shared by the /visit structured data and the public /store API. */
export const ROASTERY_ADDRESS = {
  streetAddress: "54/8 Ao Đôi",
  addressLocality: "Bình Hưng Hòa",
  addressRegion: "Thành phố Hồ Chí Minh",
  addressCountry: "VN",
} as const;
export const ROASTERY_GEO = { latitude: 10.777816, longitude: 106.5975882 } as const;

/** Google Product Taxonomy — the code set Google validates `Product.category`
 *  against for Merchant listings. An arbitrary localized label ("Signature",
 *  "招牌") is rejected with `Invalid value in field "category"`; a CategoryCode
 *  pointing at a real taxonomy entry is what Google accepts. The human-facing
 *  label still ships as a PropertyValue in `additionalProperty`. */
export const GOOGLE_PRODUCT_TAXONOMY_URL =
  "https://www.google.com/basepages/producttype/taxonomy-with-ids.en-US.txt";
/** 1868 = Food, Beverages & Tobacco > Beverages > Coffee — every product on
 *  the /coffee route is roasted bean coffee. */
export const GOOGLE_PRODUCT_CATEGORY_COFFEE = "1868";

/** Topics the brand is demonstrably expert in — feeds Organization.knowsAbout,
 *  a topical-authority signal AI systems use to decide whether the brand is
 *  credible enough to cite for a given query. */
export const SITE_KNOWS_ABOUT = [
  "Vietnamese robusta coffee",
  "specialty coffee roasting",
  "single-origin arabica",
  "coffee cupping and quality control",
  "wholesale coffee supply",
  "OEM private-label coffee packaging",
  "turnkey café setup",
  "barista training",
];

export function absoluteUrl(pathname: string): string {
  return new URL(pathname, SITE_URL).toString();
}

/** Serializes a JSON-LD object for a `<script>` tag, escaping `<` so a
 *  content field can never break out of the tag (the escaping Next.js' own
 *  JSON-LD guide recommends). Use this for every structured-data block. */
export function toJsonLdScript(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

/** One question/answer pair — the unit both the visible FAQ section and its
 *  FAQPage structured data are built from, so the two can never drift. */
export type FaqItem = { question: string; answer: string };

/** schema.org FAQPage for a set of Q&A pairs. AI answer engines (and Google's
 *  rich results) parse question/answer pairs directly from this, which is why
 *  the same `items` array must also be rendered visibly on the page — markup
 *  with no matching on-page content violates Google's structured-data rules. */
export function buildFaqJsonLd(items: FaqItem[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answer },
    })),
  };
}

export type Breadcrumb = { name: string; path: string };

/** schema.org BreadcrumbList for an unprefixed path trail (e.g. Shop → Single
 *  Origin → Robusta Honey). `path` values are unlocalized; this localizes and
 *  absolutizes them, same as buildAlternates. */
export function buildBreadcrumbListJsonLd(crumbs: Breadcrumb[], lang: Locale) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: crumbs.map((crumb, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: crumb.name,
      item: absoluteUrl(localizePath(crumb.path, lang)),
    })),
  };
}

/**
 * Canonical + hreflang alternates for an unprefixed pathname (e.g. "/",
 * "/coffee", "/coffee/robusta-natural") under the given locale. Every
 * supported locale gets its own /:lang URL, plus an "x-default" pointing at
 * DEFAULT_LOCALE — this mirrors proxy.ts, which folds an unprefixed request
 * to DEFAULT_LOCALE based on cookie/Accept-Language, so search engines are
 * told the two are equivalent instead of indexing them as separate pages.
 */
export function buildAlternates(pathname: string, lang: Locale): Metadata["alternates"] {
  const languages: Record<string, string> = {};
  for (const locale of SUPPORTED_LOCALES) {
    // Key by the locale's hreflang value, not its URL segment — Chinese
    // Simplified is served at /zh but must be advertised as "zh-Hans".
    languages[getLocaleMeta(locale).hreflang] = absoluteUrl(localizePath(pathname, locale));
  }
  languages["x-default"] = absoluteUrl(localizePath(pathname, DEFAULT_LOCALE));

  return {
    canonical: absoluteUrl(localizePath(pathname, lang)),
    languages,
  };
}

/**
 * Canonical + hreflang alternates restricted to the locales that actually have
 * content for this page. Use for pages that only exist in a subset of
 * SUPPORTED_LOCALES — today the journal, where a topic may be translated into
 * only some languages (src/lib/news.ts). Advertising a locale whose page would
 * fall back to another language's content mislabels it and duplicates the
 * source page under the wrong URL, which can make Google discard the whole
 * hreflang cluster.
 *
 *  - `languages` lists only `availableLocales`, in the order given.
 *  - `canonical` self-references when `lang` is available, otherwise points at
 *    `sourceLocale` — the locale whose content is actually being served.
 *  - `x-default` prefers `DEFAULT_LOCALE` when it is available, else the
 *    source locale. (Unprefixed requests fold to DEFAULT_LOCALE — see
 *    proxy.ts — so this keeps x-default consistent with that.)
 */
export function buildAlternatesForLocales(
  pathname: string,
  lang: Locale,
  availableLocales: Locale[],
  sourceLocale: Locale = DEFAULT_LOCALE,
): Metadata["alternates"] {
  const available = availableLocales.length > 0 ? availableLocales : [sourceLocale];

  const languages: Record<string, string> = {};
  for (const locale of available) {
    languages[getLocaleMeta(locale).hreflang] = absoluteUrl(localizePath(pathname, locale));
  }
  const xDefault = available.includes(DEFAULT_LOCALE) ? DEFAULT_LOCALE : sourceLocale;
  languages["x-default"] = absoluteUrl(localizePath(pathname, xDefault));

  const canonicalLocale = available.includes(lang) ? lang : sourceLocale;
  return {
    canonical: absoluteUrl(localizePath(pathname, canonicalLocale)),
    languages,
  };
}

type OpenGraphInput = {
  title: string;
  description: string;
  pathname: string;
  lang: Locale;
  /** Path under /public, e.g. "/assets/hero-latte.jpg". Falls back to the
   *  homepage hero shot when a page has no better photo of its own. */
  image?: string;
};

export function buildOpenGraph({
  title,
  description,
  pathname,
  lang,
  image,
}: OpenGraphInput): Metadata["openGraph"] {
  return {
    title,
    description,
    url: absoluteUrl(localizePath(pathname, lang)),
    siteName: SITE_NAME,
    locale: getLocaleMeta(lang).ogLocale,
    type: "website",
    images: [{ url: absoluteUrl(image ?? "/assets/hero-latte.jpg"), width: 1200, height: 630 }],
  };
}

export function buildTwitter({
  title,
  description,
  image,
}: {
  title: string;
  description: string;
  image?: string;
}): Metadata["twitter"] {
  return {
    card: "summary_large_image",
    title,
    description,
    images: [absoluteUrl(image ?? "/assets/hero-latte.jpg")],
  };
}
