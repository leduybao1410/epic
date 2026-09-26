import Link from "next/link";
import { getTranslations, t } from "@/i18n/locales";
import { DEFAULT_LOCALE } from "@/i18n/paths";

/**
 * Shared not-found UI for everything under /:lang — reached whenever a
 * route segment in this layout calls notFound() (e.g. an unknown product
 * slug on the product detail page) or an unmatched URL falls through here.
 * There's no request-scoped access to the active :lang segment from this
 * file, so copy is rendered in the site's default locale.
 */
export default function LangNotFound() {
  const dict = getTranslations(DEFAULT_LOCALE);
  const tt = (key: string, fallback?: string) => t(dict, key, fallback);

  return (
    <div className="flex flex-col items-center px-5 md:px-14 py-32 text-center">
      <div className="font-mono text-[13px] tracking-[0.16em] text-orange-dark uppercase">
        {tt("notFound.eyebrow", "404")}
      </div>
      <h1 className="mt-4 mb-3 font-display text-[44px] leading-[1.1] font-normal">
        {tt("notFound.title", "We couldn't find that page")}
      </h1>
      <p className="mb-8 max-w-[440px] text-[15px] leading-[1.6] text-body-muted">
        {tt(
          "notFound.body",
          "It may have been moved, or the link is out of date.",
        )}
      </p>
      <Link
        href={`/${DEFAULT_LOCALE}/coffee`}
        className="rounded-full bg-orange px-[28px] py-[13px] text-[13px] tracking-[0.06em] text-white uppercase transition-opacity hover:opacity-90"
      >
        {tt("notFound.cta", "Browse our coffee →")}
      </Link>
    </div>
  );
}
