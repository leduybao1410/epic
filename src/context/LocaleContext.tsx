"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { Locale } from "@/i18n/types";

function getTranslationValue(
  translations: unknown,
  key: string,
  fallback?: string,
): string {
  const keys = key.split(".");
  let value: unknown = translations;
  for (const k of keys) {
    value = value && typeof value === "object" ? (value as Record<string, unknown>)[k] : undefined;
  }
  return typeof value === "string" ? value : (fallback ?? key);
}

type LocaleContextType = {
  locale: Locale;
  t: (key: string, fallback?: string) => string;
  translations: unknown;
};

const LocaleContext = createContext<LocaleContextType | undefined>(undefined);

export function LocaleProvider({
  children,
  locale,
  translations,
}: {
  children: ReactNode;
  locale: Locale;
  translations: unknown;
}) {
  const value: LocaleContextType = {
    locale,
    translations,
    t: (key, fallback) => getTranslationValue(translations, key, fallback),
  };

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale() {
  const context = useContext(LocaleContext);
  if (context === undefined) {
    throw new Error("useLocale must be used within a LocaleProvider");
  }
  return context;
}
