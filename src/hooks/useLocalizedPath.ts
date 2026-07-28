"use client";

import { useLocale } from "@/context/LocaleContext";

/** Prefixes a path with the active locale, e.g. "/coffee" -> "/vi/coffee". */
export function useLocalizedPath() {
  const { locale } = useLocale();
  return (path: string) => {
    if (path === "/") return `/${locale}`;
    return `/${locale}${path.startsWith("/") ? path : `/${path}`}`;
  };
}
