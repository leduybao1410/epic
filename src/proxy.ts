import { recordStorefrontVisit } from "@/lib/wordpress-traffic";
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
    const localizedPath = pathname.slice(prefixLocale.length + 1).replace(/\/$/, "");
    const flow = /^\/coffee\/[^/]+$/.test(localizedPath) ? "product_detail"
      : ["/coffee", "/shop"].includes(localizedPath) ? "catalog"
      : localizedPath.startsWith("/checkout") ? "checkout"
      : "unknown";
    if (request.method === "GET") {
      // Next hides its internal Flight headers from Proxy.
      const purpose = request.headers.get("sec-purpose") ?? request.headers.get("purpose") ?? "";
      const prefetch = /\bprefetch\b/i.test(purpose);
      recordStorefrontVisit(flow, prefetch);
    }

    // Already localized — nothing to rewrite. The [lang] segment carries the
    // authoritative locale into the root layout (now nested at
    // app/[lang]/layout.tsx) via route params, so there is no proxy-set
    // header to forward here.
    return NextResponse.next();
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
  // `ingest` is the PostHog proxy (next.config.ts). It must never be
  // locale-prefixed, or analytics would be redirected to /vi/ingest/... and drop.
  matcher: ["/((?!_next|api|assets|ingest|favicon.ico|.*\\..*).*)"],
};
