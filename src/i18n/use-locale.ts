"use client";

import { useLocale } from "@/context/LocaleContext";

export function useI18n() {
  const { t, locale, translations } = useLocale();

  return {
    t,
    locale,
    translations,
    isVietnamese: locale === "vi",
    isEnglish: locale === "en",
  };
}
