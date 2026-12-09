"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { Bean } from "@/lib/data";
import {
  BREW_PARAM,
  TASTE_PARAM,
  partitionBeansByTaste,
  recommendBeansForTaste,
  type BrewPreset,
  type TasteProfile,
} from "@/lib/coffee-recommendations";
import { useI18n } from "@/i18n/use-locale";
import { useLocalizedPath } from "@/hooks/useLocalizedPath";
import { HomeProductCard } from "@/components/HomeProductCard";
import { ProductListAnalytics } from "@/components/ProductListAnalytics";
import { trackUxClick } from "@/lib/analytics";

type PhinBrew = "phin" | "espresso";
type PouroverBrew = "pourover" | "coldbrew";

const TASTE_CARDS: {
  id: TasteProfile;
  titleKey: string;
  titleFallback: string;
  badgeKey: string;
  badgeFallback: string;
  descriptionKey: string;
  descriptionFallback: string;
  ctaAllKey: string;
  ctaAllFallback: string;
  listLabel: string;
}[] = [
  {
    id: "phin-espresso",
    titleKey: "home.brewShowcase.phinEspresso.title",
    titleFallback: "Phin & Espresso",
    badgeKey: "home.brewShowcase.phinEspresso.badge",
    badgeFallback: "Recommended: Blend",
    descriptionKey: "home.brewShowcase.phinEspresso.description",
    descriptionFallback:
      "Rich body, sweet finish — built for Vietnamese phin, milk coffee, and espresso machines.",
    ctaAllKey: "home.brewShowcase.phinEspresso.ctaAll",
    ctaAllFallback: "View all Blends →",
    listLabel: "Phin & Espresso",
  },
  {
    id: "pourover-coldbrew",
    titleKey: "home.brewShowcase.pouroverColdbrew.title",
    titleFallback: "Pour Over & Cold Brew",
    badgeKey: "home.brewShowcase.pouroverColdbrew.badge",
    badgeFallback: "Recommended: Single Origin",
    descriptionKey: "home.brewShowcase.pouroverColdbrew.description",
    descriptionFallback:
      "Clean clarity and bright fruit-floral aromatics — Arabica, Gesha, and Heirloom single origins.",
    ctaAllKey: "home.brewShowcase.pouroverColdbrew.ctaAll",
    ctaAllFallback: "View all Single Origins →",
    listLabel: "Pour Over & Cold Brew",
  },
];

export function BrewMethodShowcase({
  beans,
}: {
  beans: Bean[];
  featuredBeans?: Bean[];
}) {
  const [activeTaste, setActiveTaste] = useState<TasteProfile>("phin-espresso");
  const [phinBrew, setPhinBrew] = useState<PhinBrew>("phin");
  const [pouroverBrew, setPouroverBrew] = useState<PouroverBrew>("pourover");
  const { t, locale } = useI18n();
  const localizedPath = useLocalizedPath();

  const activeBrew: BrewPreset =
    activeTaste === "phin-espresso" ? phinBrew : pouroverBrew;

  const grouped = useMemo(() => partitionBeansByTaste(beans), [beans]);

  const tasteCounts = useMemo(
    () => ({
      "phin-espresso": grouped.phinEspresso.filter((b) => b.inStock).length,
      "pourover-coldbrew": grouped.pouroverColdbrew.filter((b) => b.inStock).length,
    }),
    [grouped],
  );

  const visible = useMemo(() => {
    const inStock = recommendBeansForTaste(beans, activeTaste, {
      inStockOnly: true,
      limit: 4,
      diverseOrigins: true,
    });
    if (inStock.length > 0) return inStock;
    return recommendBeansForTaste(beans, activeTaste, {
      inStockOnly: false,
      limit: 4,
      diverseOrigins: true,
    });
  }, [beans, activeTaste]);

  const activeMeta = TASTE_CARDS.find((card) => card.id === activeTaste)!;

  if (beans.length === 0) return null;

  const catalogHref = localizedPath(
    `/coffee?${TASTE_PARAM}=${activeTaste}&${BREW_PARAM}=${activeBrew}`,
  );
  const subBrewOptions: { value: BrewPreset; label: string }[] =
    activeTaste === "phin-espresso"
      ? [
          {
            value: "phin",
            label: t("coffee.phinEspresso.subPills.phin", "Phin filter"),
          },
          {
            value: "espresso",
            label: t("coffee.phinEspresso.subPills.espresso", "Espresso machine"),
          },
        ]
      : [
          {
            value: "pourover",
            label: t("coffee.pouroverColdbrew.subPills.pourover", "Pour Over"),
          },
          {
            value: "coldbrew",
            label: t("coffee.pouroverColdbrew.subPills.coldbrew", "Cold Brew"),
          },
        ];

  const activeBrewLabel = t(
    `productDetail.brewPresetLabels.${activeBrew}`,
    activeBrew,
  );
  const preselectCue = t(
    "productDetail.preselectedForBrew",
    "Pre-selected roast & grind for {brew} — adjust anytime.",
  ).replace("{brew}", activeBrewLabel);

  return (
    <section
      id="home-coffee-selection"
      className="cv-auto scroll-mt-24 px-5 py-12 md:px-14 md:py-16"
    >
      <div className="border-t border-border pt-7">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="eyebrow text-orange-dark">
              {t("home.brewShowcase.eyebrow", "Recommended by brew style")}
            </div>
            <h2 className="mt-2 font-display text-[32px] leading-[1.08] font-normal sm:text-[42px]">
              {t("home.brewShowcase.title", "How do you brew at home?")}
            </h2>
          </div>
          <Link
            href={catalogHref}
            className="hidden text-[14px] tracking-[0.06em] text-orange-dark uppercase transition-colors hover:text-ink sm:inline-block"
          >
            {t(activeMeta.ctaAllKey, activeMeta.ctaAllFallback)}
          </Link>
        </div>

        <p className="mt-3 max-w-[60ch] text-[15px] leading-[1.6] text-body-muted">
          {t(
            "home.brewShowcase.body",
            "Pick your brew style in one tap — EPIC surfaces the right beans and pre-selects roast & grind so you can order right away.",
          )}
        </p>
      </div>

      {/* 2-Gu instant taste selector */}
      <div
        role="group"
        aria-label={t("coffee.tastePickerLabel", "Choose your brew style")}
        className="mt-6 grid grid-cols-1 gap-3.5 md:grid-cols-2"
      >
        {TASTE_CARDS.map((card) => {
          const isActive = activeTaste === card.id;
          const inStockCount = tasteCounts[card.id];
          return (
            <button
              key={card.id}
              type="button"
              aria-pressed={isActive}
              onClick={() => {
                setActiveTaste(card.id);
                trackUxClick("brew_method", "brew_showcase", locale);
              }}
              className={`flex min-h-11 cursor-pointer flex-col items-start rounded-2xl border p-5 text-left transition-colors ${
                isActive
                  ? "border-ink bg-ink text-kraft shadow-soft"
                  : "border-border-strong bg-alt/60 text-ink hover:border-ink"
              }`}
            >
              <div className="flex w-full flex-wrap items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center rounded-full px-3 py-1 font-mono text-[11px] tracking-[0.06em] uppercase ${
                    isActive
                      ? "bg-orange text-white"
                      : "bg-foam text-orange-dark"
                  }`}
                >
                  {t(card.badgeKey, card.badgeFallback)}
                </span>
                {inStockCount > 0 && (
                  <span
                    className={`font-mono text-[11px] tracking-[0.04em] ${
                      isActive ? "text-panel-body" : "text-body-muted"
                    }`}
                  >
                    {t("coffee.inStockCount", "{} ready to ship").replace(
                      "{}",
                      String(inStockCount),
                    )}
                  </span>
                )}
              </div>
              <span className="mt-3 font-display text-[22px] leading-[1.15] font-normal sm:text-[26px]">
                {t(card.titleKey, card.titleFallback)}
              </span>
              <span
                className={`mt-1.5 text-[14px] leading-[1.55] ${
                  isActive ? "text-panel-body" : "text-body-muted"
                }`}
              >
                {t(card.descriptionKey, card.descriptionFallback)}
              </span>
            </button>
          );
        })}
      </div>

      {/* Sub-brew preset toggle for roast & grind defaults */}
      <div className="mt-4 mb-8 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {subBrewOptions.map((opt) => {
            const isSelected = activeBrew === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={isSelected}
                onClick={() => {
                  if (activeTaste === "phin-espresso") {
                    setPhinBrew(opt.value as PhinBrew);
                  } else {
                    setPouroverBrew(opt.value as PouroverBrew);
                  }
                  trackUxClick("brew_method", "brew_showcase", locale);
                }}
                className={`min-h-11 cursor-pointer rounded-full border px-4 py-2 font-mono text-[12px] tracking-[0.05em] uppercase transition-colors ${
                  isSelected
                    ? "border-ink bg-ink text-kraft"
                    : "border-border-strong bg-transparent text-body hover:border-ink"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
        <p className="text-[13px] leading-[1.45] text-body-muted">
          {preselectCue}
        </p>
      </div>

      <ProductListAnalytics
        beans={visible}
        listName={`Shop by taste · ${activeMeta.listLabel}`}
      />
      <div
        className={`grid grid-cols-1 gap-7 sm:grid-cols-2 ${
          visible.length === 3 ? "lg:grid-cols-3" : "lg:grid-cols-4"
        }`}
      >
        {visible.map((bean) => (
          <HomeProductCard
            key={bean.slug}
            bean={bean}
            recommendedBrew={activeBrew}
            listName={`Shop by taste · ${activeMeta.listLabel}`}
          />
        ))}
      </div>

      <div className="mt-8 flex items-center justify-between border-t border-border pt-6">
        <Link href={catalogHref} className="btn btn-outline btn-md">
          {t(activeMeta.ctaAllKey, activeMeta.ctaAllFallback)}
        </Link>
        <Link
          href={localizedPath("/coffee")}
          className="font-mono text-[12px] tracking-[0.08em] text-body-muted uppercase transition-colors hover:text-ink"
        >
          {t("home.brewShowcase.viewAll", "View all coffee →")}
        </Link>
      </div>
    </section>
  );
}
