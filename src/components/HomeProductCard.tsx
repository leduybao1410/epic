"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ReliableImage } from "@/components/ReliableImage";
import type { Bean } from "@/lib/data";
import { useI18n } from "@/i18n/use-locale";
import { useLocalizedPath } from "@/hooks/useLocalizedPath";
import { QuickViewModal } from "@/components/QuickViewModal";
import { beanToGaItem, trackSelectItem, trackUxClick } from "@/lib/analytics";
import { localizedProductCopy } from "@/lib/product-copy";
import { fetchProductVariations } from "@/lib/product-variations-client";
import { BREW_PARAM, type BrewPreset } from "@/lib/coffee-recommendations";

export function HomeProductCard({
  bean,
  showBestSellerBadge = false,
  listName = "homepage",
  clampTitle = false,
  recommendedBrew = null,
}: {
  bean: Bean;
  showBestSellerBadge?: boolean;
  listName?: string;
  /** Limit the product name to two lines with an ellipsis (event rails). */
  clampTitle?: boolean;
  /** Optional brew preset from the active recommendation context. */
  recommendedBrew?: BrewPreset | null;
}) {
  const { t, locale, translations } = useI18n();
  const copy = localizedProductCopy(bean, translations, t, locale);
  const localizedPath = useLocalizedPath();
  const [quickViewOpen, setQuickViewOpen] = useState(false);
  const quickViewTriggerRef = useRef<HTMLButtonElement>(null);
  const baseProductPath = localizedPath(`/coffee/${bean.slug}`);
  const productPath = recommendedBrew
    ? `${baseProductPath}?${BREW_PARAM}=${encodeURIComponent(recommendedBrew)}`
    : baseProductPath;

  function prefetchVariations() {
    if (bean.inStock && bean.productType === "variable" && bean.variations.length === 0) {
      void fetchProductVariations(bean.id).catch(() => {});
    }
  }

  function openQuickView() {
    prefetchVariations();
    trackUxClick("quick_view", "home_product_card", locale);
    setQuickViewOpen(true);
  }

  return (
    <article
      className="group flex h-full flex-col"
      onMouseEnter={prefetchVariations}
      onFocus={prefetchVariations}
    >
      <div className="relative">
        <Link
          href={productPath}
          onClick={() => trackSelectItem(beanToGaItem(bean), listName)}
          aria-label={copy.name}
          className={`relative flex aspect-square items-center justify-center overflow-hidden rounded-2xl font-mono text-[12px] text-muted transition-shadow duration-300 group-hover:shadow-lift ${bean.image ? "bg-black" : "bg-alt"}`}
          style={{ opacity: bean.inStock ? 1 : 0.5 }}
        >
          {bean.image ? (
            <ReliableImage
              src={bean.image}
              alt={copy.name}
              fill
              sizes="(max-width: 640px) 100vw, (max-width: 768px) 50vw, (max-width: 1024px) 33vw, (max-width: 1280px) 25vw, 20vw"
              className="object-contain transition-transform duration-300 group-hover:scale-[1.03]"
            />
          ) : <span>[ bag — {copy.name} ]</span>}
          {showBestSellerBadge && <span className="absolute top-3 left-3 z-10 rounded-full bg-orange px-[9px] py-1 text-[10px] tracking-[0.1em] text-white uppercase">{t("coffee.bestSeller")}</span>}
          {!bean.inStock && <span className="absolute top-3 right-3 rounded-full bg-ink px-[9px] py-1 text-[10px] tracking-[0.1em] text-kraft uppercase">{t("coffee.outOfStock")}</span>}
        </Link>
      </div>
      <Link href={productPath} onClick={() => trackSelectItem(beanToGaItem(bean), listName)} className="mt-4 flex flex-1 flex-col">
        <span className="font-mono text-[11px] tracking-[0.12em] text-orange-dark">{bean.origin}</span>
        <span
          className={`mt-1 mb-0.5 font-display text-[27px] transition-colors group-hover:text-orange${clampTitle ? " line-clamp-2" : ""}`}
          title={clampTitle ? copy.name : undefined}
        >
          {copy.name}
        </span>
        <span className="mb-3 text-[14px] text-body-muted">{copy.notes}</span>
      </Link>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
        <span className="font-mono text-[15px] tabular-nums text-ink">{bean.price}</span>
        <button
          ref={quickViewTriggerRef}
          type="button"
          onClick={openQuickView}
          onFocus={prefetchVariations}
          disabled={!bean.inStock}
          aria-label={
            bean.inStock
              ? `${t("coffee.quickOrder", "Quick order")} — ${copy.name}`
              : `${copy.name} — ${t("coffee.outOfStock")}`
          }
          className="min-h-11 shrink-0 cursor-pointer rounded-full bg-orange px-4 py-2 font-sans text-[11px] font-medium tracking-[0.08em] text-white uppercase transition-colors duration-200 hover:bg-orange-dark active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-alt disabled:text-body-muted"
        >
          {bean.inStock ? t("coffee.quickOrder", "Quick order") : t("coffee.outOfStock")}
        </button>
      </div>
      <QuickViewModal
        bean={bean}
        open={quickViewOpen}
        onClose={() => {
          setQuickViewOpen(false);
          requestAnimationFrame(() => quickViewTriggerRef.current?.focus());
        }}
        listName={listName}
        defaultBrew={recommendedBrew}
      />
    </article>
  );
}
