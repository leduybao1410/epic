"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Bean, GrindType, PackVariation, RoastType } from "@/lib/data";
import {
  DEFAULT_GRIND,
  DEFAULT_ROASTING,
  GRIND_OPTIONS,
  PACK_OPTIONS,
  ROASTING_OPTIONS,
  wholesaleTierUnitPrice,
} from "@/lib/data";
import { useCart } from "@/components/CartContext";
import { QuantityStepper } from "@/components/QuantityStepper";
import { useI18n } from "@/i18n/use-locale";
import { formatVnd, parseVndPrice } from "@/lib/currency";
import { beanToGaItem, trackViewItem } from "@/lib/analytics";

/**
 * The interactive half of the product detail page: grind-type selector,
 * pack-size selector, quantity stepper, and add-to-bag button. Split out as
 * its own client component (mirroring BeanCard's justAdded pattern in
 * CoffeeShop.tsx) so the rest of the page — image, copy, description,
 * related products — can stay a plain server component.
 *
 * Pack size works one of two ways, depending on whether this product has
 * been converted to a real WooCommerce variable product (see
 * `bean.variations`/PackVariation in src/lib/data.ts):
 *  - Real variations present → each size button IS a specific WooCommerce
 *    variation with its own price/weight; the quantity stepper then sets how
 *    many bags to add. Selecting 1kg also reveals the wholesale per-kg
 *    tiers (≥5kg / ≥10kg, read from `bean.wholesaleTiers`), with the rule
 *    that currently applies auto-highlighted as the quantity changes.
 *  - No variations (still a Simple product) → falls back to the original
 *    PACK_OPTIONS quantity-multiplier trick: picking "2" is just quantity
 *    2 of the same product/price, priced and weighed like any other
 *    quantity-2 line. The quantity stepper is hidden in this mode (the pack
 *    picker IS the quantity).
 * Grind type never changes price either way; it's carried through checkout
 * purely as a prep note for the roastery (see resolveCartLines in
 * src/lib/cart.ts).
 */
export function ProductPurchase({ bean }: { bean: Bean }) {
  const { addToBag } = useCart();
  const { t } = useI18n();
  const [grind, setGrind] = useState<GrindType>(DEFAULT_GRIND);
  const [roasting, setRoasting] = useState<RoastType>(DEFAULT_ROASTING);

  const hasVariations = bean.variations.length > 0;
  const sortedVariations = useMemo(
    () => [...bean.variations].sort((a, b) => a.weightGrams - b.weightGrams),
    [bean.variations],
  );
  const defaultVariationId = useMemo(() => {
    const firstInStock = sortedVariations.find((v) => v.inStock);
    return (firstInStock ?? sortedVariations[0])?.variationId ?? null;
  }, [sortedVariations]);

  const [variationId, setVariationId] = useState<number | null>(defaultVariationId);
  // How many bags to add for a real variation — always ≥1, capped at 99
  // (same ceiling as resolveCartLines). Hidden for simple products, where
  // the PACK_OPTIONS picker below already IS the quantity.
  const [quantity, setQuantity] = useState<number>(1);
  // Product data (and therefore its variations) can change between
  // navigations of this same client component instance (React can reuse
  // this component across a client-side Link to a different product) —
  // reset the selection during render rather than in an effect (the
  // react.dev-recommended "adjusting state when a prop changes" pattern)
  // so it never briefly points at a variation from the previous product.
  const [lastBeanId, setLastBeanId] = useState(bean.id);
  if (bean.id !== lastBeanId) {
    setLastBeanId(bean.id);
    setVariationId(defaultVariationId);
    setQuantity(1);
  }
  const selectedVariation: PackVariation | null =
    sortedVariations.find((v) => v.variationId === variationId) ?? null;

  const [packSize, setPackSize] = useState<number>(PACK_OPTIONS[0]?.value ?? 1);
  const [justAdded, setJustAdded] = useState(false);
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Wholesale tiers for the 1kg pack, sorted ascending — see
  // Bean.wholesaleTiers / wholesaleTierUnitPrice in src/lib/data.ts. When
  // the 1kg variation is selected, the row whose threshold the current
  // quantity meets is highlighted as the applied rule.
  const sortedTiers = useMemo(
    () => [...bean.wholesaleTiers].sort((a, b) => a.minKg - b.minKg),
    [bean.wholesaleTiers],
  );
  const isOneKgSelected = selectedVariation?.weightGrams === 1000;

  // GA4 — view_item, once per product. React can reuse this component across
  // a client-side navigation to a different product, so the id guard fires
  // it again exactly when the bean actually changes (initial mount included).
  const lastViewTrackedId = useRef<number | null>(null);
  useEffect(() => {
    if (lastViewTrackedId.current === bean.id) return;
    lastViewTrackedId.current = bean.id;
    trackViewItem(beanToGaItem(bean, hasVariations ? quantity : packSize, grind, selectedVariation, roasting));
  }, [bean, hasVariations, quantity, packSize, grind, roasting, selectedVariation]);

  useEffect(() => {
    return () => {
      if (resetTimer.current) clearTimeout(resetTimer.current);
    };
  }, []);

  const canAdd = bean.inStock && (!hasVariations || (selectedVariation?.inStock ?? false));

  // The unit price this quantity is actually charged at: the wholesale tier
  // rate for a 1kg line that qualifies, otherwise the variation/bean's own
  // price. Mirrors the resolver + sidebar so the detail page never shows a
  // different number than checkout.
  const baseUnitPrice = hasVariations && selectedVariation
    ? parseVndPrice(selectedVariation.price)
    : parseVndPrice(bean.price);
  const effectiveUnitPrice = wholesaleTierUnitPrice(bean, selectedVariation?.weightGrams ?? 0, quantity) ?? baseUnitPrice;

  function handleAdd() {
    if (!canAdd) return;
    if (hasVariations && selectedVariation) {
      addToBag(bean, quantity, grind, roasting, {
        variationId: selectedVariation.variationId,
        weightLabel: selectedVariation.weightLabel,
        price: selectedVariation.price,
        weightGrams: selectedVariation.weightGrams,
      });
    } else {
      addToBag(bean, packSize, grind, roasting, null);
    }
    setJustAdded(true);
    if (resetTimer.current) clearTimeout(resetTimer.current);
    resetTimer.current = setTimeout(() => setJustAdded(false), 1500);
  }

  const totalPrice = hasVariations
    ? formatVnd(effectiveUnitPrice * quantity)
    : formatVnd(parseVndPrice(bean.price) * packSize);
  const label = !canAdd
    ? t("coffee.outOfStock")
    : justAdded
      ? t("coffee.added", "Added ✓")
      : `${t("productDetail.addToBag", "Add to bag")} — ${totalPrice}`;

  return (
    <div className="space-y-5">
      <div>
        <div className="mb-2 font-mono text-[12px] tracking-[0.08em] text-body-muted uppercase">
          {t("productDetail.grindLabel", "Grind")}
        </div>
        <div className="flex flex-wrap gap-2">
          {GRIND_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setGrind(opt.value)}
              disabled={!bean.inStock}
              aria-pressed={grind === opt.value}
              className={`cursor-pointer rounded-full border px-4 py-2 text-[13px] transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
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

      <div>
        <div className="mb-2 font-mono text-[12px] tracking-[0.08em] text-body-muted uppercase">
          {t("productDetail.roastingLabel", "Roasting")}
        </div>
        <div className="flex flex-wrap gap-2">
          {ROASTING_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setRoasting(opt.value)}
              disabled={!bean.inStock}
              aria-pressed={roasting === opt.value}
              className={`cursor-pointer rounded-full border px-4 py-2 text-[13px] transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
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

      {hasVariations ? (
        <div>
          <div className="mb-2 font-mono text-[12px] tracking-[0.08em] text-body-muted uppercase">
            {t("productDetail.packLabel", "Pack size")}
          </div>
          <div className="flex flex-wrap gap-2">
            {sortedVariations.map((v) => (
              <button
                key={v.variationId}
                type="button"
                onClick={() => setVariationId(v.variationId)}
                disabled={!bean.inStock || !v.inStock}
                aria-pressed={variationId === v.variationId}
                title={v.inStock ? undefined : t("coffee.outOfStock")}
                className={`cursor-pointer rounded-full border px-4 py-2 text-[13px] transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                  variationId === v.variationId
                    ? "border-ink bg-ink text-kraft"
                    : "border-border-strong text-ink hover:border-ink"
                }`}
              >
                {v.weightLabel} · {v.price}
              </button>
            ))}
          </div>
        </div>
      ) : (
        // Only rendered once there's an actual choice to make. PACK_OPTIONS
        // currently lists all three sizes so this row is visible, but only
        // the `enabled` ones are clickable — the rest render as disabled
        // "coming soon" buttons (see PACK_OPTIONS in src/lib/data.ts).
        PACK_OPTIONS.length > 1 && (
          <div>
            <div className="mb-2 font-mono text-[12px] tracking-[0.08em] text-body-muted uppercase">
              {t("productDetail.packLabel", "Pack size")}
            </div>
            <div className="flex flex-wrap gap-2">
              {PACK_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setPackSize(opt.value)}
                  disabled={!bean.inStock || !opt.enabled}
                  aria-pressed={packSize === opt.value}
                  title={opt.enabled ? undefined : t("productDetail.packComingSoon", "Coming soon")}
                  className={`cursor-pointer rounded-full border px-4 py-2 text-[13px] transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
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
        )
      )}

      {/* Wholesale tier subtext — only shown while the 1kg variation is
          selected (the only size tiers apply to). Lists the standard
          per-kg rate plus each wholesale threshold, with the rule the
          current quantity actually qualifies for highlighted in ink; the
          others stay muted. Re-evaluates live as the quantity changes, so
          bumping 1kg from 4 to 5 to 10 bags visibly lights up the new rule. */}
      {hasVariations && isOneKgSelected && sortedTiers.length > 0 && (
        <div>
          <div className="mb-2 font-mono text-[12px] tracking-[0.08em] text-body-muted uppercase">
            {t("productDetail.wholesaleLabel", "Wholesale price per kg")}
          </div>
          <ul className="inline-flex flex-col items-start gap-1.5">
            {[
              {
                key: "base",
                label: t("productDetail.wholesaleStandard", "Standard"),
                pricePerKg: baseUnitPrice,
                minKg: 1,
                active: effectiveUnitPrice === baseUnitPrice,
              },
              ...sortedTiers.map((tier) => ({
                key: `tier-${tier.minKg}`,
                label: `≥ ${tier.minKg}kg`,
                pricePerKg: tier.pricePerKg,
                minKg: tier.minKg,
                active: effectiveUnitPrice === tier.pricePerKg,
              })),
            ].map((row) => (
              <button
                key={row.key}
                type="button"
                onClick={() => setQuantity(row.minKg)}
                aria-pressed={row.active}
                aria-current={row.active ? "step" : undefined}
                className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg border px-3 py-2 font-mono text-[12px] transition-colors ${
                  row.active
                    ? "border-ink bg-ink text-kraft"
                    : "border-border-strong text-body-muted hover:border-ink hover:text-ink"
                }`}
              >
                <span className="tracking-[0.04em]">{row.label}</span>
                <span className="tabular-nums">
                  {formatVnd(row.pricePerKg)}
                  {t("productDetail.wholesalePerKg", "/kg")}
                </span>
              </button>
            ))}
          </ul>
        </div>
      )}

      {/* Quantity stepper for a real variation — hidden for a simple
          product, where the PACK_OPTIONS picker above already sets the
          bag count. */}
      {hasVariations && (
        <div>
          <div className="mb-2 font-mono text-[12px] tracking-[0.08em] text-body-muted uppercase">
            {t("productDetail.quantityLabel", "Quantity")}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <QuantityStepper value={quantity} onChange={setQuantity} />
            <span className="font-mono text-[12px] text-body-muted">
              × {formatVnd(effectiveUnitPrice)} = {formatVnd(effectiveUnitPrice * quantity)}
            </span>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={handleAdd}
        disabled={!canAdd}
        aria-live="polite"
        className={`inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full px-8 py-[16px] text-[13px] tracking-[0.08em] uppercase transition-all duration-200 active:scale-95 disabled:cursor-not-allowed disabled:bg-alt disabled:text-body-muted ${
          justAdded ? "bg-ink text-kraft" : "bg-orange text-white hover:opacity-90"
        }`}
      >
        {label}
      </button>
    </div>
  );
}
