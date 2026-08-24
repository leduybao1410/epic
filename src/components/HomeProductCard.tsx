"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { Bean } from "@/lib/data";
import { useCart } from "@/components/CartContext";
import { useI18n } from "@/i18n/use-locale";
import { useLocalizedPath } from "@/hooks/useLocalizedPath";
import { QuickViewModal } from "@/components/QuickViewModal";
import { beanToGaItem, trackSelectItem } from "@/lib/analytics";

/**
 * Product card for the homepage's "Best sellers" and "Featured beans"
 * sections — mirrors BeanCard in CoffeeShop.tsx (same image treatment, price
 * row, add-to-bag button with a brief "Added ✓" pulse) so the homepage grid
 * and the shop grid feel like the same component family, plus two things
 * BeanCard doesn't have: a bestSeller ribbon (shown for the Best sellers
 * row only) and a "Quick view" trigger that appears over the image on
 * hover/focus and opens QuickViewModal — a minimal grind + add-to-bag
 * dialog — without leaving the homepage.
 */
export function HomeProductCard({
  bean,
  showBestSellerBadge = false,
  listName = "homepage",
}: {
  bean: Bean;
  showBestSellerBadge?: boolean;
  /** GA4 item_list_name — which homepage section this card belongs to. */
  listName?: string;
}) {
  const { addToBag } = useCart();
  const { t } = useI18n();
  const localizedPath = useLocalizedPath();
  const [justAdded, setJustAdded] = useState(false);
  const [quickViewOpen, setQuickViewOpen] = useState(false);
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (resetTimer.current) clearTimeout(resetTimer.current);
    };
  }, []);

  function handleAdd(e: React.MouseEvent) {
    // Card is a Link to the product detail page — the add-to-bag button
    // sits inside it, so stop the click from bubbling into a navigation.
    e.preventDefault();
    e.stopPropagation();
    addToBag(bean);
    setJustAdded(true);
    if (resetTimer.current) clearTimeout(resetTimer.current);
    resetTimer.current = setTimeout(() => setJustAdded(false), 1500);
  }

  function handleQuickView(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    setQuickViewOpen(true);
  }

  return (
    <>
      <Link
        href={localizedPath(`/coffee/${bean.slug}`)}
        onClick={() => trackSelectItem(beanToGaItem(bean), listName)}
        className="group flex h-full flex-col"
      >
        <div
          className={`relative flex aspect-[4/5] items-center justify-center overflow-hidden rounded-2xl font-mono text-[12px] text-muted ${
            bean.image ? "" : "bg-alt"
          } ${justAdded ? "animate-add-flash-ring" : ""}`}
          style={{ opacity: bean.inStock ? 1 : 0.5 }}
        >
          {showBestSellerBadge && (
            <span className="absolute top-3 left-3 z-10 rounded-full bg-orange px-[9px] py-1 text-[10px] tracking-[0.1em] text-white uppercase">
              {t("coffee.bestSeller")}
            </span>
          )}
          {bean.image ? (
            // Product photos are served from the shop owner's own
            // WordPress/WooCommerce site, whose domain isn't known at build
            // time (comes from the WC_URL env var), so next/image's static
            // remotePatterns allowlist doesn't fit here — same as BeanCard.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={bean.image}
              alt={bean.name}
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
              loading="lazy"
            />
          ) : (
            <span>[ bag — {bean.name} ]</span>
          )}
          {!bean.inStock && (
            <span className="absolute top-3 right-3 rounded-full bg-ink px-[9px] py-1 text-[10px] tracking-[0.1em] text-kraft uppercase">
              {t("coffee.outOfStock")}
            </span>
          )}
          {/* Quick view trigger — invisible until the image is hovered
              (or the button gets keyboard focus), then fades/slides in
              over the photo. Opens QuickViewModal for this bean. */}
          <div className="absolute inset-0 flex items-center justify-center bg-ink/0 opacity-0 transition-all duration-200 group-hover:bg-ink/25 group-hover:opacity-100 focus-within:bg-ink/25 focus-within:opacity-100">
            <button
              type="button"
              onClick={handleQuickView}
              className="translate-y-2 cursor-pointer rounded-full bg-kraft px-4 py-[9px] font-mono text-[11px] tracking-[0.08em] text-ink uppercase shadow-lg transition-transform duration-200 group-hover:translate-y-0 hover:bg-white"
            >
              {t("coffee.quickView", "Quick view")}
            </button>
          </div>
        </div>
        <div className="mt-4 font-mono text-[11px] tracking-[0.12em] text-orange-dark">
          {bean.origin}
        </div>
        <div className="mt-1 mb-0.5 font-display text-[27px] group-hover:text-orange">
          {bean.name}
        </div>
        <div className="mb-3 text-[14px] text-body-muted">
          {t(`products.${bean.slug}.notes`, bean.notes)}
        </div>
        <div className="mt-auto flex items-center justify-between border-t border-border pt-3">
          <span className="font-mono text-[15px]">{bean.price}</span>
          <button
            type="button"
            onClick={handleAdd}
            disabled={!bean.inStock}
            aria-live="polite"
            className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-[12px] tracking-[0.08em] uppercase transition-all duration-200 active:scale-95 disabled:cursor-not-allowed disabled:text-body-muted ${
              justAdded
                ? "bg-ink text-kraft"
                : "text-orange hover:bg-alt hover:text-ink disabled:hover:bg-transparent"
            }`}
          >
            {bean.inStock
              ? justAdded
                ? t("coffee.added", "Added ✓")
                : t("coffee.addToBag")
              : t("coffee.outOfStock")}
          </button>
        </div>
      </Link>
      <QuickViewModal
        bean={bean}
        open={quickViewOpen}
        onClose={() => setQuickViewOpen(false)}
        listName={listName}
      />
    </>
  );
}
