"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useCart } from "@/components/CartContext";
import { useI18n } from "@/i18n/use-locale";
import { useLocalizedPath } from "@/hooks/useLocalizedPath";
import { formatVnd, parseVndPrice } from "@/lib/currency";
import { GRIND_OPTIONS, PACK_OPTIONS, ROASTING_OPTIONS, wholesaleTierUnitPrice, type PackVariation } from "@/lib/data";

/**
 * Slide-out cart panel, shared across every page via CartProvider's
 * isSidebarOpen state. Opens automatically on addToBag() (see
 * CartContext.tsx) and can also be toggled from the nav's Bag control.
 * Kept mounted at all times (not conditionally rendered) so the
 * slide/fade transition can play in both directions.
 */
export function CartSidebar() {
  const {
    items,
    subtotal,
    updateQuantity,
    updateGrind,
    updateRoasting,
    updateVariation,
    removeItem,
    isSidebarOpen,
    closeSidebar,
    appliedCouponCode,
    coupon,
    applyCoupon,
    removeCoupon,
  } = useCart();
  const { t } = useI18n();
  const localizedPath = useLocalizedPath();

  // Draft text for the code input — only committed to the shared
  // appliedCouponCode (and re-quoted) once Apply is clicked, same split as
  // the checkout page's own couponInput/appliedCode.
  const [couponInput, setCouponInput] = useState("");

  // Per-line pack-size choice for still-simple products (see PACK_OPTIONS in
  // src/lib/data.ts), kept deliberately separate from the `quantity` field.
  // The pack buttons below are quantity shortcuts, but which one shows as
  // "selected" is frozen — from the line's first render (an enabled option
  // its starting quantity matches, e.g. 250g at quantity 1) or the first
  // explicit click — and never re-derived. The +/- stepper writes only to
  // `quantity`, so changing the bag count can't silently "auto-select" a
  // different pack size just because it happens to share a bag-count
  // multiple (e.g. quantity 2 must not light up "500g"). In the future,
  // once each size carries its own price tag, "2 × 500g" and "1 × 1kg"
  // will be distinct purchasable lines; this keeps the fallback row from
  // blurring them together today. A disabled "coming soon" option can never
  // show as selected (see the `opt.enabled` gate below).
  const [pickedPackByLine, setPickedPackByLine] = useState<Record<string, number>>({});

  // Live pack-size variations for the products in the cart, keyed by product
  // id — fetched on open so the size-switch buttons work even for lines whose
  // bean came from the shop grid (bulk-listed beans carry an empty
  // `variations` array; see /api/products/variations). Missing product ids
  // simply have no entry here, in which case the line falls back to the
  // PACK_OPTIONS row (a genuinely simple product) or the plain label.
  const [variationsByProduct, setVariationsByProduct] = useState<Record<number, PackVariation[]>>({});

  useEffect(() => {
    if (!isSidebarOpen || items.length === 0) return;
    // Only fetch the products we don't have variations for yet — refetching
    // everything on every open would be wasteful and could flicker the row
    // back to the fallback while it loads.
    const missingIds = Array.from(new Set(items.map((i) => i.bean.id))).filter(
      (id) => variationsByProduct[id] === undefined,
    );
    if (missingIds.length === 0) return;
    let cancelled = false;
    fetch("/api/products/variations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productIds: missingIds }),
    })
      .then(async (r) => {
        if (cancelled) return;
        const data = await r.json();
        if (!r.ok) return;
        const incoming = (data.variations ?? {}) as Record<number, PackVariation[]>;
        setVariationsByProduct((prev) => {
          const next = { ...prev };
          for (const [id, variations] of Object.entries(incoming)) {
            next[Number(id)] = variations;
          }
          return next;
        });
      })
      .catch(() => {
        // Network/parse failure — leave the id(s) unfetched so the fallback
        // PACK_OPTIONS/label rendering stays put rather than a broken row.
      });
    return () => {
      cancelled = true;
    };
  }, [isSidebarOpen, items, variationsByProduct]);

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
      if (e.key === "Escape") closeSidebar();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isSidebarOpen, closeSidebar]);

  // Drop pack-choice bookkeeping for lines that left the cart, so a
  // re-added line with a different starting quantity re-freezes fresh
  // instead of inheriting a stale pack highlight.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPickedPackByLine((prev) => {
      const liveKeys = new Set(
        items.map((i) => `${i.bean.slug}-${i.grind}-${i.roasting}-${i.variation?.variationId ?? "base"}`),
      );
      let changed = false;
      const next: Record<string, number> = {};
      for (const [key, value] of Object.entries(prev)) {
        if (liveKeys.has(key)) {
          next[key] = value;
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [items]);

  return (
    <div
      className={`fixed inset-0 z-[200] ${isSidebarOpen ? "" : "pointer-events-none"}`}
      aria-hidden={!isSidebarOpen}
    >
      <div
        onClick={closeSidebar}
        aria-hidden="true"
        className={`absolute inset-0 bg-ink/40 transition-opacity duration-300 ${isSidebarOpen ? "opacity-100" : "opacity-0"
          }`}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("cart.title")}
        className={`absolute top-0 right-0 flex h-full w-full max-w-[420px] flex-col border-l border-border bg-kraft shadow-2xl transition-transform duration-300 ease-out ${isSidebarOpen ? "translate-x-0" : "translate-x-full"
          }`}
      >
        <div className="flex items-center justify-between border-b border-border px-6 py-5">
          <h2 className="font-display text-[22px] font-normal">{t("cart.title")}</h2>
          <button
            type="button"
            onClick={closeSidebar}
            aria-label={t("nav.closeMenu", "Close")}
            className="flex h-9 w-9 cursor-pointer items-center justify-center text-ink"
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
          <div className="flex flex-1 flex-col items-center justify-center gap-4 px-8 text-center">
            <p className="text-[15px] text-body-muted">{t("cart.empty")}</p>
            <Link
              href={localizedPath("/coffee")}
              onClick={closeSidebar}
              className="text-[13px] tracking-[0.08em] text-orange uppercase hover:text-ink"
            >
              {t("cart.browse")}
            </Link>
          </div>
        ) : (
          <>
            <div className="flex-1 divide-y divide-border overflow-y-auto px-6">
              {items.map(({ bean, quantity, grind, roasting, variation }) => {
                const variationId = variation?.variationId ?? null;
                const lineKey = `${bean.slug}-${grind}-${roasting}-${variationId ?? "base"}`;

                // Live pack-size variations for this product — from the
                // on-open fetch first (so grid-added lines get real buttons
                // too), falling back to the bean's own variations (product-
                // detail adds already carry them). Empty for a genuinely
                // simple product, which keeps using the PACK_OPTIONS row.
                const variations = (variationsByProduct[bean.id] ?? bean.variations ?? [])
                  .slice()
                  .sort((a, b) => a.weightGrams - b.weightGrams);
                const hasVariations = variations.length > 0;

                // The size this line is currently charged at: its own
                // variation when set, otherwise what the checkout resolver
                // will pick for a variation-less line on a variable product
                // (cheapest in-stock) — matching resolveCartLines' fallback.
                const effectiveVariation = variation
                  ? variations.find((v) => v.variationId === variationId) ?? null
                  : (variations.filter((v) => v.inStock).sort((a, b) => parseVndPrice(a.price) - parseVndPrice(b.price))[0] ??
                    variations[0] ??
                    null);

                const weightGrams = effectiveVariation?.weightGrams ?? bean.weightGrams;
                const baseUnitPrice = effectiveVariation
                  ? parseVndPrice(effectiveVariation.price)
                  : parseVndPrice(bean.price);
                // Show the wholesale tier price when this 1kg line qualifies
                // — the same math the checkout resolver applies
                // (wholesaleTierUnitPrice), so the sidebar matches what the
                // customer is actually charged.
                const unitPriceNumber =
                  wholesaleTierUnitPrice(bean, weightGrams, quantity) ?? baseUnitPrice;
                const unitPrice = formatVnd(unitPriceNumber);
                const lineTotal = formatVnd(unitPriceNumber * quantity);

                // Freeze this line's initial pack-size match the first time
                // it renders — see the pickedPackByLine comment above. Same
                // "adjust state during render" pattern ProductPurchase.tsx
                // uses to reset its variation selection on a product change.
                if (!hasVariations && pickedPackByLine[lineKey] === undefined) {
                  const match = PACK_OPTIONS.find((o) => o.enabled && o.value === quantity);
                  setPickedPackByLine((prev) =>
                    prev[lineKey] !== undefined
                      ? prev
                      : { ...prev, [lineKey]: match ? match.value : -1 },
                  );
                }
                return (
                <div key={lineKey} className="flex items-center gap-4 py-5">
                  <div
                    className={`h-[68px] w-[56px] shrink-0 grow-0 basis-[56px] overflow-hidden rounded-lg ${bean.image ? "" : "bg-alt"
                      }`}
                    style={{ maxWidth: 56, maxHeight: 68 }}
                  >
                    {bean.image && (
                      // Explicit width/height keep this thumbnail pinned to
                      // 56x68 regardless of the source image's own
                      // dimensions — object-cover then crops to fill it.
                      <Image
                        src={bean.image}
                        alt={bean.name}
                        width={56}
                        height={68}
                        className="block h-full w-full object-cover"
                      />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-display text-[17px] leading-tight">{bean.name}</div>
                    <div className="mt-1 flex items-center gap-1.5 font-mono text-[12px] text-body-muted">
                      <span>{unitPrice}</span>
                      {/* A real variation's size — shown as a plain chip here;
                          the size-switch row below (when the product has real
                          variations) is where it can be changed. */}
                      {effectiveVariation && (
                        <span className="rounded-full border border-border-strong px-2 py-[1px] text-[10px] tracking-[0.03em] uppercase">
                          {effectiveVariation.weightLabel}
                        </span>
                      )}
                    </div>

                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {GRIND_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => updateGrind(bean.slug, grind, opt.value, roasting, variationId)}
                          aria-pressed={grind === opt.value}
                          className={`cursor-pointer rounded-full border px-2.5 py-[3px] text-[10px] tracking-[0.02em] uppercase transition-colors ${
                            grind === opt.value
                              ? "border-ink bg-ink text-kraft"
                              : "border-border-strong text-body-muted hover:border-ink hover:text-ink"
                          }`}
                        >
                          {t(opt.labelKey, opt.fallback)}
                        </button>
                      ))}
                    </div>

                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {ROASTING_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => updateRoasting(bean.slug, grind, roasting, opt.value, variationId)}
                          aria-pressed={roasting === opt.value}
                          className={`cursor-pointer rounded-full border px-2.5 py-[3px] text-[10px] tracking-[0.02em] uppercase transition-colors ${
                            roasting === opt.value
                              ? "border-ink bg-ink text-kraft"
                              : "border-border-strong text-body-muted hover:border-ink hover:text-ink"
                          }`}
                        >
                          {t(opt.labelKey, opt.fallback)}
                        </button>
                      ))}
                    </div>

                    {/* Pack-size row. For a product with real variations:
                        buttons that switch THIS line to a different size
                        variation (updateVariation merges into an existing
                        line for the new size if one is already in the bag).
                        The +/- stepper below still only changes quantity, so
                        switching sizes is a deliberate, separate action. For
                        a still-simple product, falls back to the PACK_OPTIONS
                        quantity-multiplier buttons (see PACK_OPTIONS in
                        src/lib/data.ts). */}
                    {hasVariations ? (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {variations.map((v) => {
                          const isActive = (variation?.variationId ?? effectiveVariation?.variationId) === v.variationId;
                          return (
                            <button
                              key={v.variationId}
                              type="button"
                              onClick={() =>
                                updateVariation(bean.slug, grind, roasting, variationId, {
                                  variationId: v.variationId,
                                  weightLabel: v.weightLabel,
                                  price: v.price,
                                  weightGrams: v.weightGrams,
                                })
                              }
                              disabled={!bean.inStock || !v.inStock}
                              aria-pressed={isActive}
                              title={v.inStock ? undefined : t("coffee.outOfStock")}
                              className={`cursor-pointer rounded-full border px-2.5 py-[3px] text-[10px] tracking-[0.02em] uppercase transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                                isActive
                                  ? "border-ink bg-ink text-kraft"
                                  : "border-border-strong text-body-muted hover:border-ink hover:text-ink"
                              }`}
                            >
                              {v.weightLabel}
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      PACK_OPTIONS.length > 1 && (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {PACK_OPTIONS.map((opt) => {
                          // Decoupled from `quantity`: which pack option
                          // shows as selected is frozen once — from the
                          // line's first render (see the freeze above, an
                          // enabled option its starting quantity matches,
                          // e.g. 250g at quantity 1) or the first explicit
                          // click — and never re-derived. The +/- stepper
                          // below writes only to `quantity`, so changing the
                          // bag count can't "auto-select" a different pack
                          // size just because it happens to share a bag-count
                          // multiple (e.g. quantity 2 must not light up
                          // "500g"). In the future, once each size carries
                          // its own price tag, "2 × 500g" and "1 × 1kg" will
                          // be distinct purchasable lines; this keeps the
                          // fallback row from blurring them together today.
                          // Only an `enabled` option can ever show as
                          // selected, so a disabled "coming soon" size never
                          // lights up.
                          const isActive = opt.enabled && pickedPackByLine[lineKey] === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => {
                                setPickedPackByLine((prev) => ({ ...prev, [lineKey]: opt.value }));
                                updateQuantity(bean.slug, grind, roasting, null, opt.value);
                              }}
                              disabled={!opt.enabled}
                              aria-pressed={isActive}
                              title={opt.enabled ? undefined : t("productDetail.packComingSoon", "Coming soon")}
                              className={`cursor-pointer rounded-full border px-2.5 py-[3px] text-[10px] tracking-[0.02em] uppercase transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                                isActive
                                  ? "border-ink bg-ink text-kraft"
                                  : "border-border-strong text-body-muted hover:border-ink hover:text-ink"
                              }`}
                            >
                              {t(opt.labelKey, opt.fallback)}
                            </button>
                          );
                        })}
                      </div>
                    )
                    )}

                    <div className="mt-3 flex items-center gap-3">
                      <div className="flex items-center rounded-full border border-border-strong">
                        <button
                          type="button"
                          onClick={() => updateQuantity(bean.slug, grind, roasting, variationId, quantity - 1)}
                          aria-label={t("cart.decreaseQty")}
                          className="w-7 cursor-pointer py-1 text-[14px] leading-none"
                        >
                          –
                        </button>
                        <span className="min-w-[18px] text-center font-mono text-[12px]">
                          {quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateQuantity(bean.slug, grind, roasting, variationId, quantity + 1)}
                          aria-label={t("cart.increaseQty")}
                          className="w-7 cursor-pointer py-1 text-[14px] leading-none"
                        >
                          +
                        </button>
                      </div>
                      <Link
                        href={localizedPath(`/coffee/${bean.slug}`)}
                        onClick={closeSidebar}
                        aria-label={t("cart.viewProduct", "View product")}
                        title={t("cart.viewProduct", "View product")}
                        className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border-strong text-body-muted transition-colors hover:border-ink hover:text-ink"
                      >
                        <svg
                          width="13"
                          height="13"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <path d="M7 17 17 7" />
                          <path d="M7 7h10v10" />
                        </svg>
                      </Link>
                      <button
                        type="button"
                        onClick={() => removeItem(bean.slug, grind, roasting, variationId)}
                        className="cursor-pointer font-mono text-[11px] tracking-[0.06em] text-body-muted uppercase hover:text-orange"
                      >
                        {t("cart.remove")}
                      </button>
                    </div>
                  </div>
                  <div className="font-mono text-[14px] whitespace-nowrap">
                    {lineTotal}
                  </div>
                </div>
                );
              })}
            </div>

            <div className="border-t border-border px-6 py-6">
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
                        {t("checkout.total")}
                      </span>
                      <span className="font-mono text-[18px]">
                        {formatVnd(subtotal - coupon.discountAmount)}
                      </span>
                    </div>
                  </>
                )}
              </div>
              <Link
                href={localizedPath("/checkout")}
                onClick={closeSidebar}
                className="flex w-full cursor-pointer items-center justify-center rounded-full bg-ink px-[26px] py-[14px] text-[13px] tracking-[0.08em] !text-white uppercase transition-colors hover:bg-orange-dark"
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
