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

export function HomeProductCard({
  bean,
  showBestSellerBadge = false,
  listName = "homepage",
  clampTitle = false,
}: {
  bean: Bean;
  showBestSellerBadge?: boolean;
  listName?: string;
  /** Limit the product name to two lines with an ellipsis (event rails). */
  clampTitle?: boolean;
}) {
  const { t, locale, translations } = useI18n();
  const copy = localizedProductCopy(bean, translations, t, locale);
  const localizedPath = useLocalizedPath();
  const [quickViewOpen, setQuickViewOpen] = useState(false);
  const quickViewTriggerRef = useRef<HTMLButtonElement>(null);
  const productPath = localizedPath(`/coffee/${bean.slug}`);

  function openQuickView() {
    trackUxClick("quick_view", "home_product_card", locale);
    setQuickViewOpen(true);
  }

  return (
    <article className="group flex h-full flex-col">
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
        <button
          ref={quickViewTriggerRef}
          type="button"
          onClick={openQuickView}
          disabled={!bean.inStock}
          className="absolute right-3 bottom-3 left-3 min-h-11 cursor-pointer rounded-full bg-kraft/95 px-4 py-2 font-mono text-[11px] tracking-[0.08em] text-ink uppercase shadow-soft transition-opacity hover:bg-white disabled:cursor-not-allowed disabled:opacity-60 sm:left-auto sm:min-w-11"
        >
          {t("coffee.quickView", "Choose options")}
        </button>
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
        <span className="mt-auto border-t border-border pt-3 font-mono text-[15px]">{bean.price}</span>
      </Link>
      <QuickViewModal bean={bean} open={quickViewOpen} onClose={() => {
        setQuickViewOpen(false);
        requestAnimationFrame(() => quickViewTriggerRef.current?.focus());
      }} listName={listName} />
    </article>
  );
}
