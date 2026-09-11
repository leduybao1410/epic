"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import type { Bean, GrindType, RoastType } from "@/lib/data";
import { DEFAULT_GRIND, DEFAULT_ROASTING, GRIND_OPTIONS, PACK_OPTIONS, ROASTING_OPTIONS } from "@/lib/data";
import { useCart } from "@/components/CartContext";
import { QuantityStepper } from "@/components/QuantityStepper";
import { useI18n } from "@/i18n/use-locale";
import { useLocalizedPath } from "@/hooks/useLocalizedPath";
import { formatVnd, parseVndPrice } from "@/lib/currency";
import { beanToGaItem, trackSelectItem, trackViewItem } from "@/lib/analytics";

/**
 * Minimal "quick view" purchase modal — opened by hovering a home-page
 * product card's image (see HomeProductCard.tsx) without leaving the page.
 * Mirrors ProductPurchase.tsx's grind/pack/add-to-bag logic (product detail
 * page) in a compact dialog: no gallery, description or related products,
 * just enough to add the right line to the bag. "View full details" links
 * out to the real product detail page for anyone who wants the complete
 * picture.
 *
 * Always uses the PACK_OPTIONS quantity-multiplier fallback, never a real
 * WooCommerce variation picker — `bean` here comes from getBestSellers()/
 * getFeaturedProducts() (src/lib/products.ts), which deliberately don't
 * fetch per-product variations (that's an extra API call per product,
 * only worth it on the product detail page where the picker is actually
 * shown), so `bean.variations` is always empty at this call site. Someone
 * who wants a real per-size price sees it via "View full details" instead.
 *
 * Kept mounted (one per HomeProductCard) rather than conditionally rendered
 * so it can fade/scale in and out, the same pattern CartSidebar.tsx uses for
 * its slide transition.
 */
export function QuickViewModal({
  bean,
  open,
  onClose,
  listName = "homepage",
}: {
  bean: Bean;
  open: boolean;
  onClose: () => void;
  /** GA4 item_list_name — which homepage section this modal was opened from. */
  listName?: string;
}) {
  const { addToBag } = useCart();
  const { t } = useI18n();
  const localizedPath = useLocalizedPath();
  const [grind, setGrind] = useState<GrindType>(DEFAULT_GRIND);
  const [roasting, setRoasting] = useState<RoastType>(DEFAULT_ROASTING);
  const [packSize, setPackSize] = useState<number>(PACK_OPTIONS[0]?.value ?? 1);
  const [justAdded, setJustAdded] = useState(false);
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevOpenRef = useRef(false);

  useEffect(() => {
    return () => {
      if (resetTimer.current) clearTimeout(resetTimer.current);
    };
  }, []);

  // GA4 — selecting an item from a list (open = quick view) and viewing it.
  // Only fires on the open transition, not on every re-render while open.
  useEffect(() => {
    if (open && !prevOpenRef.current) {
      trackSelectItem(beanToGaItem(bean), listName);
      trackViewItem(beanToGaItem(bean, packSize, grind, undefined, roasting));
    }
    prevOpenRef.current = open;
  }, [open, bean, listName, packSize, grind, roasting]);

  useEffect(() => {
    if (!open) return;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  function handleAdd() {
    addToBag(bean, packSize, grind, roasting);
    setJustAdded(true);
    if (resetTimer.current) clearTimeout(resetTimer.current);
    resetTimer.current = setTimeout(() => setJustAdded(false), 1500);
  }

  const totalPrice = formatVnd(parseVndPrice(bean.price) * packSize);
  const addLabel = !bean.inStock
    ? t("coffee.outOfStock")
    : justAdded
      ? t("coffee.added", "Added ✓")
      : `${t("productDetail.addToBag", "Add to bag")} — ${totalPrice}`;

  return (
    <div
      className={`fixed inset-0 z-[210] flex items-center justify-center p-4 ${
        open ? "" : "pointer-events-none"
      }`}
      aria-hidden={!open}
    >
      <div
        onClick={onClose}
        aria-hidden="true"
        className={`absolute inset-0 bg-ink/50 transition-opacity duration-300 ${
          open ? "opacity-100" : "opacity-0"
        }`}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={bean.name}
        className={`relative flex w-full max-w-[560px] flex-col gap-6 overflow-hidden rounded-2xl bg-kraft p-6 shadow-2xl transition-all duration-300 ease-out sm:flex-row sm:p-7 ${
          open ? "translate-y-0 scale-100 opacity-100" : "translate-y-3 scale-95 opacity-0"
        }`}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={t("nav.closeMenu", "Close")}
          className="absolute top-4 right-4 z-10 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-kraft/90 text-ink"
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <line x1="5" y1="5" x2="19" y2="19" />
            <line x1="19" y1="5" x2="5" y2="19" />
          </svg>
        </button>

        <div
          className={`relative aspect-square w-full shrink-0 self-start overflow-hidden rounded-xl font-mono text-[12px] text-muted sm:w-[200px] ${
            bean.image ? "" : "flex items-center justify-center bg-alt"
          }`}
          style={{ opacity: bean.inStock ? 1 : 0.5 }}
        >
          {bean.image ? (
            <Image
              src={bean.image}
              alt={bean.name}
              fill
              sizes="(max-width: 640px) 100vw, 200px"
              className="object-cover"
            />
          ) : (
            <span>[ bag — {bean.name} ]</span>
          )}
        </div>

        <div className="flex min-w-0 flex-1 flex-col">
          <div className="font-mono text-[11px] tracking-[0.12em] text-orange-dark">
            {bean.origin}
          </div>
          <div className="mt-1 font-display text-[26px] leading-tight">{bean.name}</div>
          <div className="mt-1 font-mono text-[15px]">{bean.price}</div>
          <div className="mt-2 text-[13px] leading-[1.5] text-body-muted">
            {t(`products.${bean.slug}.notes`, bean.notes)}
          </div>

          <div className="mt-4">
            <div className="mb-2 font-mono text-[11px] tracking-[0.08em] text-body-muted uppercase">
              {t("productDetail.grindLabel", "Grind")}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {GRIND_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setGrind(opt.value)}
                  disabled={!bean.inStock}
                  aria-pressed={grind === opt.value}
                  className={`cursor-pointer rounded-full border px-3 py-[6px] text-[12px] transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                    grind === opt.value
                      ? "border-ink bg-ink text-kraft"
                      : "border-border-strong text-ink hover:border-ink"
                  }`}
                >
                  {t(opt.labelKey, opt.fallback)}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-3">
            <div className="mb-2 font-mono text-[11px] tracking-[0.08em] text-body-muted uppercase">
              {t("productDetail.roastingLabel", "Roasting")}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {ROASTING_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setRoasting(opt.value)}
                  disabled={!bean.inStock}
                  aria-pressed={roasting === opt.value}
                  className={`cursor-pointer rounded-full border px-3 py-[6px] text-[12px] transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                    roasting === opt.value
                      ? "border-ink bg-ink text-kraft"
                      : "border-border-strong text-ink hover:border-ink"
                  }`}
                >
                  {t(opt.labelKey, opt.fallback)}
                </button>
              ))}
            </div>
          </div>

          {/* Same "only show if there's an actual choice" rule as
              ProductPurchase.tsx / CartSidebar.tsx — skipped while
              PACK_OPTIONS has a single entry. */}
          {PACK_OPTIONS.length > 1 && (
            <div className="mt-3">
              <div className="mb-2 font-mono text-[11px] tracking-[0.08em] text-body-muted uppercase">
                {t("productDetail.packLabel", "Pack size")}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {PACK_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setPackSize(opt.value)}
                    disabled={!bean.inStock}
                    aria-pressed={packSize === opt.value}
                    className={`cursor-pointer rounded-full border px-3 py-[6px] text-[12px] transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                      packSize === opt.value
                        ? "border-ink bg-ink text-kraft"
                        : "border-border-strong text-ink hover:border-ink"
                    }`}
                  >
                    {t(opt.labelKey, opt.fallback)}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Free-form quantity entry alongside the PACK_OPTIONS shortcuts
              above — packSize doubles as quantity here (see the class doc
              comment), so the stepper just writes straight into it. */}
          <div className="mt-3">
            <div className="mb-2 font-mono text-[11px] tracking-[0.08em] text-body-muted uppercase">
              {t("productDetail.quantityLabel", "Quantity")}
            </div>
            <QuantityStepper value={packSize} onChange={setPackSize} />
          </div>

          <button
            type="button"
            onClick={handleAdd}
            disabled={!bean.inStock}
            aria-live="polite"
            className={`mt-5 inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full px-6 py-[13px] text-[13px] tracking-[0.08em] uppercase transition-all duration-200 active:scale-95 disabled:cursor-not-allowed disabled:bg-alt disabled:text-body-muted ${
              justAdded ? "bg-ink text-kraft" : "bg-orange text-white hover:opacity-90"
            }`}
          >
            {addLabel}
          </button>

          <Link
            href={localizedPath(`/coffee/${bean.slug}`)}
            onClick={onClose}
            className="mt-3 self-start text-[12px] tracking-[0.06em] text-orange-dark uppercase hover:text-ink"
          >
            {t("coffee.viewFullDetails", "View full details →")}
          </Link>
        </div>
      </div>
    </div>
  );
}
