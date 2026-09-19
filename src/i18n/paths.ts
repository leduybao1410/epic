import type { Locale, TextDirection } from "@/i18n/types";

/** Single source of truth for supported/default locale — isomorphic (no
    server-only deps), so both middleware and client components can use it. */
export const DEFAULT_LOCALE: Locale = "en";
export const SUPPORTED_LOCALES: Locale[] = ["en", "vi", "ru", "hi", "zh", "ko", "ja"];

/** Per-locale presentation + SEO metadata. One record instead of scattering
 *  ternaries ("vi" ? ... : ...) across the app, so adding a locale is a single
 *  edit here plus its dictionary file. */
export type LocaleMeta = {
  /** URL segment (also the `Locale` literal). */
  code: Locale;
  /** Short uppercase code shown in the language switcher. */
  shortLabel: string;
  /** Endonym — the language's own name, for `lang`/`title`/aria labels. */
  nativeName: string;
  /** English name — used for fallback labels and logs. */
  englishName: string;
  /** `hreflang` value for alternates (may carry a script/region qualifier,
   *  e.g. Chinese Simplified → "zh-Hans", which is not the URL segment). */
  hreflang: string;
  /** Open Graph `og:locale` value (territory form, e.g. "ru_RU"). */
  ogLocale: string;
  /** BCP-47 tag for `Intl` date/number formatting (e.g. "ja-JP"). */
  intlTag: string;
  /** Text direction. All current locales are LTR, but the field keeps the
   *  layout honest if an RTL locale is added later. */
  dir: TextDirection;
};

export const LOCALE_META: Record<Locale, LocaleMeta> = {
  en: {
    code: "en",
    shortLabel: "EN",
    nativeName: "English",
    englishName: "English",
    hreflang: "en",
    ogLocale: "en_US",
    intlTag: "en-US",
    dir: "ltr",
  },
  vi: {
    code: "vi",
    shortLabel: "VI",
    nativeName: "Tiếng Việt",
    englishName: "Vietnamese",
    hreflang: "vi",
    ogLocale: "vi_VN",
    intlTag: "vi-VN",
    dir: "ltr",
  },
  ru: {
    code: "ru",
    shortLabel: "RU",
    nativeName: "Русский",
    englishName: "Russian",
    hreflang: "ru",
    ogLocale: "ru_RU",
    intlTag: "ru-RU",
    dir: "ltr",
  },
  hi: {
    code: "hi",
    shortLabel: "HI",
    nativeName: "हिन्दी",
    englishName: "Hindi",
    hreflang: "hi-IN",
    ogLocale: "hi_IN",
    intlTag: "hi-IN",
    dir: "ltr",
  },
  zh: {
    code: "zh",
    shortLabel: "中文",
    nativeName: "简体中文",
    englishName: "Chinese (Simplified)",
    hreflang: "zh-Hans",
    ogLocale: "zh_CN",
    intlTag: "zh-CN",
    dir: "ltr",
  },
  ko: {
    code: "ko",
    shortLabel: "한국어",
    nativeName: "한국어",
    englishName: "Korean",
    hreflang: "ko",
    ogLocale: "ko_KR",
    intlTag: "ko-KR",
    dir: "ltr",
  },
  ja: {
    code: "ja",
    shortLabel: "日本語",
    nativeName: "日本語",
    englishName: "Japanese",
    hreflang: "ja",
    ogLocale: "ja_JP",
    intlTag: "ja-JP",
    dir: "ltr",
  },
};

export function getLocaleMeta(locale: Locale): LocaleMeta {
  return LOCALE_META[isSupportedLocale(locale) ? locale : DEFAULT_LOCALE];
}

/** CSS-writing-direction values ("ltr"/"rtl") for the `<html>` element. */
export function getLocaleDirection(locale: Locale): TextDirection {
  return getLocaleMeta(locale).dir;
}

/** Pure locale check — safe to import from client components. */
export function isSupportedLocale(value: unknown): value is Locale {
  return typeof value === "string" && SUPPORTED_LOCALES.includes(value as Locale);
}

/** Strip a leading /:lang segment if present. "/vi/foo/bar" -> "/foo/bar", "/foo" -> "/foo". */
export function stripLocaleSegment(pathname: string): string {
  const segs = pathname.split("/").filter(Boolean);
  if (segs.length && isSupportedLocale(segs[0])) segs.shift();
  return segs.length ? `/${segs.join("/")}` : "/";
}

/** Rebuild pathname under the given locale, preserving everything else. */
export function localizePath(pathname: string, locale: Locale): string {
  const rest = stripLocaleSegment(pathname);
  return `/${locale}${rest === "/" ? "" : rest}`;
}
