"use client";

import { hasCoffeePreparationOptions } from "@/lib/product-preparation";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ReliableImage } from "@/components/ReliableImage";
import { useCart } from "@/components/CartContext";
import { useI18n } from "@/i18n/use-locale";
import { useLocalizedPath } from "@/hooks/useLocalizedPath";
import { formatVnd, parseVndPrice } from "@/lib/currency";
import { GRIND_OPTIONS, ROASTING_OPTIONS, wholesaleTierUnitPrice } from "@/lib/data";
import { formatWeight } from "@/lib/product-purchase-model";
import { localizedProductCopy } from "@/lib/product-copy";
import { setUiOverlayActive } from "@/lib/ui-overlays";

/**
 * The bag, as a slide-up sheet anchored to the bottom of the viewport on every
 * breakpoint (centered and max 560px wide from `md` up). Kept mounted at all
 * times — and marked `inert` while closed — so the slide/fade can play in both
 * directions without leaving focusable controls behind the backdrop. Opens on
 * addToBag() (see CartContext.tsx) and from the nav's Bag control.
 *
 * The sheet is a READ-ONLY summary of what was bought: grind, roasting and
 * pack size are chosen on the product detail page (ProductPurchase.tsx) and in
 * QuickViewModal, and shown here as one `size · grind · roasting` meta line per
 * item. Changing them means going back to the product page — hence the
 * "Change options" link on each row — so there is no option-switching code in
 * the cart at all, and no per-product variations fetch on open.
 */
export function CartSidebar() {
  const {
    items,
    subtotal,
    updateQuantity,
    removeItem,
    isSidebarOpen,
    closeSidebar,
    appliedCouponCode,
    coupon,
    applyCoupon,
    removeCoupon,
  } = useCart();
  const { t, locale, translations } = useI18n();
  const localizedPath = useLocalizedPath();

  // Total bags in the bag (sum of line quantities) — shown next to the title.
  const itemCount = items.reduce((n, i) => n + i.quantity, 0);

  useEffect(() => {
    setUiOverlayActive("cart-sidebar", isSidebarOpen);
    return () => setUiOverlayActive("cart-sidebar", false);
  }, [isSidebarOpen]);

  // Draft text for the code input — only committed to the shared
  // appliedCouponCode (and re-quoted) once Apply is clicked, same split as
  // the checkout page's own couponInput/appliedCode.
  const [couponInput, setCouponInput] = useState("");

  // Whether the customer's typed-and-applied code actually landed as a
  // discount — matched by code rather than the `autoApplied` flag, so a
  // typed code that also independently qualifies as auto-apply still shows
  // as applied rather than as an error.
  const typedCodeApplied =
    !appliedCouponCode ||
    (coupon.status === "ready" &&
      coupon.items.some((i) => i.code.toUpperCase() === appliedCouponCode.toUpperCase()));
  const autoAppliedCoupons =
    coupon.status === "ready" ? coupon.items.filter((i) => i.autoApplied) : [];
  const freeShippingCoupon =
    coupon.status === "ready" ? coupon.items.find((i) => i.freeShipping) : undefined;

  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  // Where focus came from, so closing the sheet puts the customer back on the
  // control that opened it (nav Bag button, add-to-bag button, …).
  const lastFocusedRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!isSidebarOpen) return;
    lastFocusedRef.current = document.activeElement as HTMLElement | null;
    closeButtonRef.current?.focus();
    return () => lastFocusedRef.current?.focus?.();
  }, [isSidebarOpen]);

  useEffect(() => {
    if (!isSidebarOpen) return;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, [isSidebarOpen]);

  useEffect(() => {
    if (!isSidebarOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        closeSidebar();
        return;
      }
      // Keep Tab inside the sheet — it covers the page, so the controls
      // behind it must not be reachable while it is open.
      if (e.key !== "Tab") return;
      const controls = dialogRef.current?.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (!controls?.length) return;
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isSidebarOpen, closeSidebar]);

  return (
    <div
      className={`fixed inset-0 z-[200] flex items-end justify-center overflow-hidden md:pb-6 ${
        isSidebarOpen ? "" : "pointer-events-none"
      }`}
      aria-hidden={!isSidebarOpen}
      inert={!isSidebarOpen}
    >
      <div
        onClick={closeSidebar}
        aria-hidden="true"
        className={`absolute inset-0 bg-ink/45 transition-opacity duration-300 ${
          isSidebarOpen ? "opacity-100" : "opacity-0"
        }`}
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={t("cart.title")}
        className={`relative flex max-h-[85dvh] w-full max-w-[560px] flex-col overflow-hidden rounded-t-[20px] border border-border bg-kraft shadow-lift transition-[transform,opacity] duration-300 ease-out md:rounded-2xl ${
          isSidebarOpen ? "translate-y-0 opacity-100" : "translate-y-[calc(100%+2rem)] opacity-0"
        }`}
      >
        {/* Drag-affordance only — this sheet is closed with the button,
            the backdrop or Escape (no swipe gesture). */}
        <div
          aria-hidden="true"
          className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-border-strong md:hidden"
        />

        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-6 pt-3 pb-4">
          <h2 className="font-display text-[22px] font-normal">
            {t("cart.title")}
            {itemCount > 0 && (
              <span className="ml-2 align-middle font-mono text-[12px] text-muted tabular-nums">
                {itemCount}
              </span>
            )}
          </h2>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={closeSidebar}
            aria-label={t("nav.closeMenu", "Close")}
            className="-mr-1.5 flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-ink transition-colors hover:bg-alt"
          >
            <svg
              width="20"
              height="20"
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
        </div>

        {items.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-5 px-8 pb-10 text-center">
            <span
              aria-hidden="true"
              className="flex h-16 w-16 items-center justify-center rounded-full bg-alt text-muted"
            >
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M6 7h12l-1 13H7L6 7Z" />
                <path d="M9 7V5a3 3 0 0 1 6 0v2" />
              </svg>
            </span>
            <p className="text-[15px] text-body-muted">{t("cart.empty")}</p>
            <Link href={localizedPath("/coffee")} onClick={closeSidebar} className="btn btn-outline btn-md">
              {t("cart.browse")}
            </Link>
          </div>
        ) : (
          <>
            <div className="min-h-0 flex-1 divide-y divide-border overflow-y-auto overscroll-contain px-6">
              {items.map(({ bean, quantity, grind, roasting, variation }) => {
                const copy = localizedProductCopy(bean, translations, t, locale);
                const variationId = variation?.variationId ?? null;
                const lineKey = `${bean.slug}-${grind}-${roasting}-${variationId ?? "base"}`;

                // Mirrors what the checkout page and CartContext.subtotal
                // price the line off: the variation's own price/weight when
                // the line has one, otherwise the bean's. A variable product
                // added without a variation (news sidebar, reorder fallback)
                // therefore reads exactly like it does at checkout.
                const weightGrams = variation?.weightGrams ?? bean.weightGrams;
                const unitPriceNumber =
                  wholesaleTierUnitPrice(bean, weightGrams, quantity) ??
                  parseVndPrice(variation?.price ?? bean.price);
                const lineTotal = formatVnd(unitPriceNumber * quantity);

                const grindLabel = GRIND_OPTIONS.find((o) => o.value === grind);
                const roastingLabel = ROASTING_OPTIONS.find((o) => o.value === roasting);
                const meta = [
                  variation?.weightLabel ?? formatWeight(bean.weightGrams),
                  hasCoffeePreparationOptions(bean) && grindLabel ? t(grindLabel.labelKey, grindLabel.fallback) : "",
                  hasCoffeePreparationOptions(bean) && roastingLabel ? t(roastingLabel.labelKey, roastingLabel.fallback) : "",
                ]
                  .filter(Boolean)
                  .join(" · ");

                return (
                  <div key={lineKey} className="flex items-start gap-4 py-5">
                    <Link
                      href={localizedPath(`/coffee/${bean.slug}`)}
                      onClick={closeSidebar}
                      className={`block h-[84px] w-[68px] shrink-0 overflow-hidden rounded-xl border border-border transition-colors hover:border-border-strong ${
                        bean.image ? "bg-black" : "bg-alt"
                      }`}
                    >
                      {bean.image && (
                        <ReliableImage
                          src={bean.image}
                          alt={copy.name}
                          width={68}
                          height={84}
                          className="block h-full w-full object-cover"
                        />
                      )}
                    </Link>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <Link
                            href={localizedPath(`/coffee/${bean.slug}`)}
                            onClick={closeSidebar}
                            className="font-display text-[18px] leading-tight transition-colors hover:text-orange"
                          >
                            {copy.name}
                          </Link>
                          {/* Read-only: the choices were made on the product
                              page and are fixed for this line. */}
                          <p className="mt-1 font-mono text-[11px] leading-[1.5] tracking-[0.02em] text-body-muted">
                            {meta}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeItem(bean.slug, grind, roasting, variationId)}
                          aria-label={t("cart.remove")}
                          title={t("cart.remove")}
                          className="-mt-1 -mr-1 flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted transition-colors hover:bg-alt hover:text-orange"
                        >
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
                            <line x1="6" y1="6" x2="18" y2="18" />
                            <line x1="18" y1="6" x2="6" y2="18" />
                          </svg>
                        </button>
                      </div>

                      <Link
                        href={localizedPath(`/coffee/${bean.slug}`)}
                        onClick={closeSidebar}
                        className="mt-1.5 inline-block text-[11px] tracking-[0.04em] text-orange-dark uppercase transition-colors hover:text-ink"
                      >
                        {t("cart.changeOptions", "Change options")} →
                      </Link>

                      <div className="mt-3 flex items-center justify-between gap-3 border-t border-border pt-3">
                        <div className="flex items-center rounded-full border border-border-strong">
                          <button
                            type="button"
                            onClick={() => updateQuantity(bean.slug, grind, roasting, variationId, quantity - 1)}
                            aria-label={t("cart.decreaseQty")}
                            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-[14px] leading-none transition-colors hover:text-orange"
                          >
                            –
                          </button>
                          <span className="min-w-[22px] text-center font-mono text-[12px] tabular-nums">
                            {quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateQuantity(bean.slug, grind, roasting, variationId, quantity + 1)}
                            aria-label={t("cart.increaseQty")}
                            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-[14px] leading-none transition-colors hover:text-orange"
                          >
                            +
                          </button>
                        </div>
                        <span className="font-mono text-[15px] whitespace-nowrap">{lineTotal}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="shrink-0 border-t border-border px-6 pt-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
              <div className="mb-4">
                <label className="mb-1.5 block font-mono text-[12px] tracking-[0.05em] text-body-muted uppercase">
                  {t("checkout.couponLabel")}
                </label>
                {appliedCouponCode ? (
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[13px] text-ink">{appliedCouponCode}</span>
                    <button
                      type="button"
                      onClick={() => {
                        removeCoupon();
                        setCouponInput("");
                      }}
                      className="cursor-pointer text-[12px] tracking-[0.05em] text-orange uppercase hover:text-ink"
                    >
                      {t("checkout.couponRemove")}
                    </button>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={couponInput}
                      onChange={(e) => setCouponInput(e.target.value)}
                      placeholder={t("checkout.couponPlaceholder")}
                      className="w-full rounded-lg border border-border-strong bg-transparent px-3 py-[8px] text-[13px] uppercase"
                    />
                    <button
                      type="button"
                      disabled={!couponInput.trim() || coupon.status === "loading"}
                      onClick={() => applyCoupon(couponInput)}
                      className="shrink-0 cursor-pointer rounded-lg border border-border-strong px-3 py-[8px] text-[12px] tracking-[0.05em] uppercase disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {coupon.status === "loading" ? t("checkout.couponApplying") : t("checkout.couponApply")}
                    </button>
                  </div>
                )}
                {appliedCouponCode && coupon.status === "ready" && !typedCodeApplied && (
                  <p className="mt-1.5 text-[12px] text-orange-dark">
                    {coupon.message ?? t("checkout.errorGeneric")}
                  </p>
                )}
                {coupon.status === "error" && (
                  <p className="mt-1.5 text-[12px] text-orange-dark">
                    {coupon.message ?? t("checkout.errorGeneric")}
                  </p>
                )}
                {autoAppliedCoupons.length > 0 && (
                  <p className="mt-1.5 text-[12px] text-orange-dark">{t("checkout.couponAutoApplied")}</p>
                )}
                {freeShippingCoupon && (
                  <p className="mt-1 text-[12px] font-medium text-orange-dark">
                    {freeShippingCoupon.code} · {t("cart.freeShipping")}
                  </p>
                )}
              </div>

              <div className="mb-4 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[13px] tracking-[0.08em] text-body-muted uppercase">
                    {t("cart.subtotal")}
                  </span>
                  <span className="font-mono text-[20px]">{formatVnd(subtotal)}</span>
                </div>
                {coupon.status === "ready" && coupon.discountAmount > 0 && (
                  <>
                    <div className="flex items-center justify-between font-mono text-[13px]">
                      <span className="text-body-muted">{t("checkout.discount")}</span>
                      <span>−{formatVnd(coupon.discountAmount)}</span>
                    </div>
                    <div className="flex items-center justify-between border-t border-border pt-1.5">
                      <span className="font-mono text-[13px] tracking-[0.05em] text-body-muted uppercase">
                        {t("retailVat.afterDiscount")}
                      </span>
                      <span className="font-mono text-[18px]">
                        {formatVnd(subtotal - coupon.discountAmount)}
                      </span>
                    </div>
                  </>
                )}
              </div>
              <p className="mb-3 text-[12px] text-body-muted">{t("retailVat.excludes")}. {t("retailVat.cartNote")}</p>
              <Link
                href={localizedPath("/checkout")}
                onClick={closeSidebar}
                className="btn btn-primary btn-lg w-full"
              >
                {t("cart.checkoutBtn")}
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
