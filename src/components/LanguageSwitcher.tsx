"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { LuChevronDown, LuGlobe } from "react-icons/lu";
import { useLocale } from "@/context/LocaleContext";
import { SUPPORTED_LOCALES, getLocaleMeta, localizePath } from "@/i18n/paths";
import type { Locale } from "@/i18n/types";

/** Persist the visitor's choice — it's what a bare "/" negotiates against on
 *  repeat visits. Kept at module scope so it's plain side-effect code rather
 *  than a render-phase mutation of a global. */
function setPreferredLocaleCookie(target: Locale) {
  document.cookie = `preferred-locale=${target}; path=/; max-age=31536000`;
}

/** Compact header language control: one button showing the active locale,
 *  opening a dropdown with every supported language (native name + code).
 *  Replaces the old row of seven inline links. */
export function LanguageSwitcher() {
  const { locale } = useLocale();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams.toString();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Close on outside click or Escape.
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const hrefFor = (target: Locale) =>
    localizePath(pathname, target) + (search ? `?${search}` : "");

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Language: ${getLocaleMeta(locale).nativeName}`}
        className="flex items-center gap-1.5 rounded-full border border-border-strong px-2.5 py-1.5 font-mono text-[12px] tracking-[0.06em] text-body uppercase transition-colors hover:border-ink hover:text-ink"
      >
        <LuGlobe className="h-[15px] w-[15px]" aria-hidden="true" />
        <span>{locale}</span>
        <LuChevronDown
          className={`h-[14px] w-[14px] transition-transform ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <ul
          role="listbox"
          aria-label="Language"
          className="absolute right-0 z-50 mt-2 w-48 overflow-hidden rounded-xl border border-border bg-kraft p-1 shadow-lg"
        >
          {SUPPORTED_LOCALES.map((code) => {
            const meta = getLocaleMeta(code);
            const active = code === locale;
            return (
              <li key={code} role="option" aria-selected={active}>
                <Link
                  href={hrefFor(code)}
                  lang={code}
                  onClick={() => {
                    setPreferredLocaleCookie(code);
                    setOpen(false);
                  }}
                  className={`flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-[13px] transition-colors ${
                    active
                      ? "bg-alt font-medium text-ink"
                      : "text-body hover:bg-alt hover:text-ink"
                  }`}
                >
                  <span>{meta.nativeName}</span>
                  <span className="font-mono text-[11px] tracking-[0.08em] text-muted uppercase">
                    {code}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
