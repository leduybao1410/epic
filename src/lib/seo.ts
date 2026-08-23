import type { Metadata } from "next";
import { DEFAULT_LOCALE, SUPPORTED_LOCALES, localizePath } from "@/i18n/paths";
import type { Locale } from "@/i18n/types";

/** Single source of truth for the live production domain — used to build
 *  absolute URLs for canonical/hreflang tags, Open Graph, and the sitemap.
 *  Update here if the site ever moves domains. */
export const SITE_URL = "https://www.epicroastery.coffee";
export const SITE_NAME = "Epic Coffee Roaster";

export function absoluteUrl(pathname: string): string {
  return new URL(pathname, SITE_URL).toString();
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
    languages[locale] = absoluteUrl(localizePath(pathname, locale));
  }
  languages["x-default"] = absoluteUrl(localizePath(pathname, DEFAULT_LOCALE));

  return {
    canonical: absoluteUrl(localizePath(pathname, lang)),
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
    locale: lang === "vi" ? "vi_VN" : "en_US",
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
