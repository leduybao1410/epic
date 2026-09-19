"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useLocale } from "@/context/LocaleContext";
import { SUPPORTED_LOCALES, getLocaleMeta, localizePath } from "@/i18n/paths";
import type { Locale } from "@/i18n/types";

/** Persist the visitor's choice — it's what a bare "/" negotiates against on
 *  repeat visits. Kept at module scope so it's plain side-effect code rather
 *  than a render-phase mutation of a global. */
function setPreferredLocaleCookie(target: Locale) {
  document.cookie = `preferred-locale=${target}; path=/; max-age=31536000`;
}

export function LanguageSwitcher() {
  const { locale } = useLocale();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams.toString();

  const hrefFor = (target: Locale) =>
    localizePath(pathname, target) + (search ? `?${search}` : "");

  const base =
    "border-b-2 px-1.5 py-1 font-mono text-[12px] tracking-[0.04em] uppercase transition-colors";

  return (
    <div
      className="flex flex-wrap items-center gap-x-0.5 gap-y-1"
      aria-label="Language"
    >
      {SUPPORTED_LOCALES.map((code, i) => {
        const meta = getLocaleMeta(code);
        const active = locale === code;
        return (
          <span key={code} className="flex items-center">
            {i > 0 && (
              <span className="px-0.5 text-border-strong" aria-hidden="true">
                /
              </span>
            )}
            <Link
              href={hrefFor(code)}
              onClick={() => setPreferredLocaleCookie(code)}
              className={`${base} ${
                active
                  ? "border-orange text-orange"
                  : "border-transparent text-muted hover:border-orange/40 hover:text-ink"
              }`}
              aria-current={active ? "page" : undefined}
              aria-label={meta.nativeName}
              lang={code}
              title={meta.nativeName}
            >
              {meta.shortLabel}
            </Link>
          </span>
        );
      })}
    </div>
  );
}
