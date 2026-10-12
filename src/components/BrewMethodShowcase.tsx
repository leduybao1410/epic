"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { Bean, BrewMethod } from "@/lib/data";
import { BREW_METHOD_OPTIONS } from "@/lib/data";
import { useI18n } from "@/i18n/use-locale";
import { useLocalizedPath } from "@/hooks/useLocalizedPath";
import { HomeProductCard } from "@/components/HomeProductCard";
import { ProductListAnalytics } from "@/components/ProductListAnalytics";
import { trackUxClick } from "@/lib/analytics";

/**
 * Homepage "shop by how you brew" section — replaces the old sales-ranked
 * Best Sellers grid with a customer-experience-first pick: three tabs
 * (Pour Over / Phin / Cold Brew) that filter the catalog by each bean's
 * `brewMethods` (see BREW_METHOD_OPTIONS in lib/data.ts, backed by a
 * WooCommerce tag of the same slug — assigned per product in wp-admin).
 *
 * Only in-stock products with the selected WooCommerce brew-method tag appear
 * as a method match, up to four. When there are no matches, a clearly labeled
 * fallback prioritizes the featured set and then the live catalog.
 */
const FALLBACK_LABELS: Record<string, string> = {
  en: "A few coffees to explore",
  vi: "Một vài loại cà phê nổi bật",
  ru: "Несколько сортов для знакомства",
  hi: "कुछ चुनिंदा कॉफ़ी",
  ja: "おすすめのコーヒー",
  ko: "추천 커피",
  zh: "精选咖啡",
};

export function BrewMethodShowcase({ beans, featuredBeans = [] }: { beans: Bean[]; featuredBeans?: Bean[] }) {
  const [active, setActive] = useState<BrewMethod>(BREW_METHOD_OPTIONS[0].value);
  const { t, locale } = useI18n();
  const localizedPath = useLocalizedPath();

  const filtered = useMemo(() => beans.filter((b) => b.brewMethods.includes(active) && b.inStock), [
    beans,
    active,
  ]);
  const fallbackBeans = useMemo(() => {
    const inStockFeatured = featuredBeans.filter((bean) => bean.inStock);
    const prioritized = [...inStockFeatured, ...beans.filter((bean) => bean.inStock)];
    return prioritized.filter((bean, index) => prioritized.findIndex((candidate) => candidate.id === bean.id) === index).slice(0, 4);
  }, [beans, featuredBeans]);
  const usingFallback = filtered.length === 0;
  const visible = usingFallback ? fallbackBeans : filtered.slice(0, 4);
  const activeOption = BREW_METHOD_OPTIONS.find((o) => o.value === active)!;

  if (beans.length === 0) return null;

  return (
    <section id="home-coffee-selection" className="cv-auto scroll-mt-24 px-5 py-12 md:px-14 md:py-16">
      <div className="mb-4 flex items-baseline justify-between border-t border-border pt-[30px]">
        <h2 className="font-display text-[32px] leading-tight font-normal sm:text-[40px]">
          {t("home.brewShowcase.title", "Shop by how you brew")}
        </h2>
        <Link
          href={localizedPath("/coffee")}
          className="text-[14px] tracking-[0.06em] text-orange-dark uppercase hover:text-ink"
        >
          {t("home.brewShowcase.viewAll", "View all coffee →")}
        </Link>
      </div>
      {usingFallback && visible.length > 0 && (
        <p className="mb-4 font-mono text-[11px] tracking-[0.08em] text-body-muted uppercase" role="status">
          {FALLBACK_LABELS[locale] ?? FALLBACK_LABELS.en}
        </p>
      )}
      <p className="mb-7 max-w-[560px] text-[15px] leading-[1.6] text-body-muted">
        {t(
          "home.brewShowcase.body",
          "Pour over, phin, or cold brew — pick how you make coffee at home and we'll point you to the beans suited for it.",
        )}
      </p>
      <div className="mb-9 flex flex-wrap gap-[10px]">
        {BREW_METHOD_OPTIONS.map((opt) => {
          const isActive = active === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => { setActive(opt.value); trackUxClick("brew_method", "brew_showcase", locale); }}
              className={`min-h-11 cursor-pointer rounded-full border border-border-strong px-[18px] py-[9px] font-mono text-[12px] tracking-[0.06em] uppercase transition-colors ${
                isActive
                  ? "border-ink bg-ink text-kraft"
                  : "bg-transparent text-body hover:border-ink"
              }`}
            >
              {t(opt.labelKey, opt.fallback)}
            </button>
          );
        })}
      </div>
      <ProductListAnalytics beans={visible} listName={`Shop by brew · ${activeOption.fallback}`} />
      <div className="grid grid-cols-1 gap-7 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
        {visible.map((b) => (
          <HomeProductCard
            key={b.slug}
            bean={b}
            listName={`Shop by brew · ${activeOption.fallback}`}
          />
        ))}
      </div>
    </section>
  );
}
