"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Bean, GrindType, PackVariation } from "@/lib/data";
import { DEFAULT_GRIND, GRIND_OPTIONS, PACK_OPTIONS } from "@/lib/data";
import { useCart } from "@/components/CartContext";
import { useI18n } from "@/i18n/use-locale";
import { formatVnd, parseVndPrice } from "@/lib/currency";
import { beanToGaItem, trackViewItem } from "@/lib/analytics";

/**
 * The interactive half of the product detail page: grind-type selector,
 * pack-size selector, and add-to-bag button. Split out as its own client
 * component (mirroring BeanCard's justAdded pattern in CoffeeShop.tsx) so
 * the rest of the page — image, copy, description, related products — can
 * stay a plain server component.
 *
 * Pack size works one of two ways, depending on whether this product has
 * been converted to a real WooCommerce variable product (see
 * `bean.variations`/PackVariation in src/lib/data.ts):
 *  - Real variations present → each size button IS a specific WooCommerce
 *    variation with its own price/weight; "Add to bag" always adds 1 of
 *    the selected one (the cart's +/- stepper handles more).
 *  - No variations (still a Simple product) → falls back to the original
 *    PACK_OPTIONS quantity-multiplier trick: picking "2" is just quantity
 *    2 of the same product/price, priced and weighed like any other
 *    quantity-2 line.
 * Grind type never changes price either way; it's carried through checkout
 * purely as a prep note for the roastery (see resolveCartLines in
 * src/lib/cart.ts).
 */
export function ProductPurchase({ bean }: { bean: Bean }) {
  const { addToBag } = useCart();
  const { t } = useI18n();
  const [grind, setGrind] = useState<GrindType>(DEFAULT_GRIND);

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
  }
  const selectedVariation: PackVariation | null =
    sortedVariations.find((v) => v.variationId === variationId) ?? null;

  const [packSize, setPackSize] = useState<number>(PACK_OPTIONS[0]?.value ?? 1);
  const [justAdded, setJustAdded] = useState(false);
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // GA4 — view_item, once per product. React can reuse this component across
  // a client-side navigation to a different product, so the id guard fires
  // it again exactly when the bean actually changes (initial mount included).
  const lastViewTrackedId = useRef<number | null>(null);
  useEffect(() => {
    if (lastViewTrackedId.current === bean.id) return;
    lastViewTrackedId.current = bean.id;
    trackViewItem(beanToGaItem(bean, hasVariations ? 1 : packSize, grind, selectedVariation));
  }, [bean, hasVariations, packSize, grind, selectedVariation]);

  useEffect(() => {
    return () => {
      if (resetTimer.current) clearTimeout(resetTimer.current);
    };
  }, []);

  const canAdd = bean.inStock && (!hasVariations || (selectedVariation?.inStock ?? false));

  function handleAdd() {
    if (!canAdd) return;
    if (hasVariations && selectedVariation) {
      addToBag(bean, 1, grind, {
        variationId: selectedVariation.variationId,
        weightLabel: selectedVariation.weightLabel,
        price: selectedVariation.price,
        weightGrams: selectedVariation.weightGrams,
      });
    } else {
      addToBag(bean, packSize, grind, null);
    }
    setJustAdded(true);
    if (resetTimer.current) clearTimeout(resetTimer.current);
    resetTimer.current = setTimeout(() => setJustAdded(false), 1500);
  }

  const totalPrice = hasVariations
    ? (selectedVariation?.price ?? bean.price)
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
