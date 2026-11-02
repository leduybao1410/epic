import "server-only";
import type { Locale } from "@/i18n/types";
import { getTranslations } from "@/i18n/locales";

/**
 * The FAQ answers shown across the site (home, coffee, visit, roastery,
 * wholesale) as data. Each group is the exact `dict.faq.<page>.items` array
 * the corresponding FaqSection renders and the page's FAQPage JSON-LD is
 * built from — so the API, the visible copy and the structured data can't
 * drift. Lets an agent answer "does Epic do OEM?", "do they ship nationwide?"
 * etc. without scraping each page.
 */

export type PublicFaq = { question: string; answer: string };
export type PublicFaqGroup = { id: string; items: PublicFaq[] };

export function buildStaticFaqs(lang: Locale) {
  const dict = getTranslations(lang);

  const groups: PublicFaqGroup[] = [
    { id: "general", items: dict.faq.home.items },
    { id: "coffee", items: dict.faq.coffee.items },
    { id: "visit", items: dict.faq.visit.items },
    { id: "contact", items: dict.faq.contact.items },
    { id: "roastery", items: dict.faq.roastery.items },
    { id: "wholesale", items: dict.faq.wholesale.items },
  ].map((group) => ({
    id: group.id,
    items: group.items.map((item) => ({ question: item.question, answer: item.answer })),
  }));

  return {
    count: groups.reduce((total, group) => total + group.items.length, 0),
    groups,
  };
}

/** Fallback-only alias kept for callers that still read the shipped dictionary. */
export const buildFaqs = buildStaticFaqs;
