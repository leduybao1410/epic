import "server-only";
import type { Locale } from "@/i18n/types";
import { getTranslations, t } from "@/i18n/locales";
import { pourovers, espresso } from "@/lib/data";

/**
 * The café's drink menu — the pour-over board and the espresso bar rendered
 * on /shop (src/app/[lang]/shop/page.tsx). Published as data so an answer
 * engine can answer "what's on the menu at Epic?" without scraping HTML.
 *
 * Drinks carry their localized tasting notes but NO prices: the shop page
 * deliberately shows the board without pricing ("On the board today — no
 * prices, just what's on offer"), so publishing prices here would contradict
 * the visible page. `note` states that explicitly for agents.
 */

type Bilingual = { en: string; vi: string; [key: string]: string };
const pick = (value: Bilingual, lang: Locale): string => value[lang] ?? value.en;

const MENU_NOTE: Bilingual = {
  en: "Café drink menu — pour-over board and espresso bar. Prices are shown in-café only and are not published online.",
  vi: "Thực đơn đồ uống tại quán — quầy pour-over và quầy espresso. Giá chỉ hiển thị tại quán, không đăng trực tuyến.",
};

export type CafeMenuItem = { id: string; name: string; notes: string };
export type CafeMenuSection = { id: string; title: string; label: string; items: CafeMenuItem[] };
export type CafeMenu = {
  note: string;
  sections: CafeMenuSection[];
};

export function buildCafeMenu(lang: Locale): CafeMenu {
  const dict = getTranslations(lang);
  const tt = (key: string, fallback?: string) => t(dict, key, fallback);

  const sections: CafeMenuSection[] = [
    {
      id: "pour-over",
      title: tt("shop.pourover.title"),
      label: tt("shop.pourover.label"),
      items: pourovers.map((drink) => ({
        id: drink.id,
        name: drink.name,
        notes: tt(`pourovers.${drink.id}.notes`, drink.notes),
      })),
    },
    {
      id: "espresso",
      title: tt("shop.espresso.title"),
      label: tt("shop.espresso.label"),
      items: espresso.map((drink) => ({
        id: drink.id,
        name: drink.name,
        notes: tt(`espressoMenu.${drink.id}.notes`, drink.notes),
      })),
    },
  ];

  return { note: pick(MENU_NOTE, lang), sections };
}
