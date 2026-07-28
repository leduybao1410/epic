import type { Locale } from "@/i18n/types";

/** Single source of truth for supported/default locale — isomorphic (no
    server-only deps), so both middleware and client components can use it. */
export const DEFAULT_LOCALE: Locale = "en";
export const SUPPORTED_LOCALES: Locale[] = ["en", "vi"];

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
