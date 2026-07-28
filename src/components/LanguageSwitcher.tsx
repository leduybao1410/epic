"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useLocale } from "@/context/LocaleContext";
import { localizePath } from "@/i18n/paths";
import type { Locale } from "@/i18n/types";

export function LanguageSwitcher() {
  const { locale } = useLocale();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams.toString();

  const hrefFor = (target: Locale) =>
    localizePath(pathname, target) + (search ? `?${search}` : "");

  // Still set the cookie — it's what bare "/" negotiates against on repeat visits.
  const setCookie = (target: Locale) => {
    document.cookie = `preferred-locale=${target}; path=/; max-age=31536000`;
  };

  const base =
    "px-2 py-1 font-mono text-[12px] tracking-[0.06em] uppercase transition-colors";

  return (
    <div className="flex items-center gap-1" aria-label="Language">
      <Link
        href={hrefFor("vi")}
        onClick={() => setCookie("vi")}
        className={`${base} ${locale === "vi" ? "text-orange" : "text-[#7a6f5c] hover:text-ink"}`}
        aria-current={locale === "vi" ? "page" : undefined}
        aria-label="Tiếng Việt"
      >
        VI
      </Link>
      <span className="text-border-strong" aria-hidden="true">
        /
      </span>
      <Link
        href={hrefFor("en")}
        onClick={() => setCookie("en")}
        className={`${base} ${locale === "en" ? "text-orange" : "text-[#7a6f5c] hover:text-ink"}`}
        aria-current={locale === "en" ? "page" : undefined}
        aria-label="English"
      >
        EN
      </Link>
    </div>
  );
}
