import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { DEFAULT_LOCALE, SUPPORTED_LOCALES, isSupportedLocale } from "@/i18n/paths";

/* Locale-prefixes every request. Detection order mirrors the Barista
   Collective reference (i18n/locales.server.ts's getLocaleFromRequest):
   preferred-locale cookie -> Accept-Language -> DEFAULT_LOCALE. Requests that
   already carry a supported /:lang prefix pass through untouched; the
   [lang] layout handles folding an unsupported segment to the default. */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const prefixLocale = SUPPORTED_LOCALES.find(
    (locale) => pathname === `/${locale}` || pathname.startsWith(`/${locale}/`),
  );
  if (prefixLocale) {
    // Forward the locale as a header so the root layout (outside the [lang]
    // segment, where <html>/<body> live) can set <html lang> without a
    // second params source.
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set("x-locale", prefixLocale);
    return NextResponse.next({ request: { headers: requestHeaders } });
  }

  const cookieLocale = request.cookies.get("preferred-locale")?.value;
  let locale = isSupportedLocale(cookieLocale) ? cookieLocale : undefined;

  if (!locale) {
    const acceptLanguage = request.headers.get("Accept-Language");
    const preferred = acceptLanguage?.split(",")[0]?.split("-")[0];
    if (isSupportedLocale(preferred)) locale = preferred;
  }

  if (!locale) locale = DEFAULT_LOCALE;

  const url = request.nextUrl.clone();
  url.pathname = `/${locale}${pathname === "/" ? "" : pathname}`;
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next|api|assets|favicon.ico|.*\\..*).*)"],
};
