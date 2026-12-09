"use client";

import { hasCoffeePreparationOptions } from "@/lib/product-preparation";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { Bean, GrindType, PackVariation, RoastType } from "@/lib/data";
import {
  DEFAULT_GRIND,
  DEFAULT_ROASTING,
  GRIND_OPTIONS,
  PACK_OPTIONS,
  ROASTING_OPTIONS,
  defaultPackVariation,
  wholesaleTierUnitPrice,
} from "@/lib/data";
import { useCart } from "@/components/CartContext";
import { QuantityStepper } from "@/components/QuantityStepper";
import { useI18n } from "@/i18n/use-locale";
import { useLocalizedPath } from "@/hooks/useLocalizedPath";
import { formatVnd, parseVndPrice } from "@/lib/currency";
import { beanToGaItem, trackUxClick, trackViewItem } from "@/lib/analytics";
import { getPurchaseSummary } from "@/lib/product-purchase-model";
import { hasActiveUiOverlay, UI_OVERLAY_CHANGE_EVENT } from "@/lib/ui-overlays";
import { BREW_PRESET_DEFAULTS, type BrewPreset } from "@/lib/coffee-recommendations";

/**
 * The interactive half of the product detail page: pack-size selector,
 * quantity stepper, and add-to-bag button. Split out as its own client
 * component (mirroring BeanCard's justAdded pattern in CoffeeShop.tsx) so the
 * rest of the page — image, copy, description, related products — can stay a
 * plain server component.
 *
 * Grind type, roasting profile and pack size are all chosen HERE rather than
 * in the cart: the bag sheet is a read-only summary of what was picked (see
 * CartSidebar.tsx), so this is the only place a line's options are set. The
 * rows render in the same order as QuickViewModal's, and the defaults match
 * the site defaults (see DEFAULT_GRIND / DEFAULT_ROASTING in src/lib/data.ts).
 *
 * Pack size works one of two ways, depending on whether this product has
 * been converted to a real WooCommerce variable product (see
 * `bean.variations`/PackVariation in src/lib/data.ts):
 *  - Real variations present → each size button IS a specific WooCommerce
 *    variation with its own price/weight; the quantity stepper then sets how
 *    many bags to add. Selecting 1kg also reveals the wholesale per-kg
 *    tiers (≥5kg today — see WHOLESALE_TIER_META in src/lib/products.ts),
 *    read from `bean.wholesaleTiers`, with the rule that currently applies
 *    auto-highlighted as the quantity changes.
 *  - No variations (still a Simple product) → falls back to the original
 *    PACK_OPTIONS quantity-multiplier trick: picking "2" is just quantity
 *    2 of the same product/price, priced and weighed like any other
 *    quantity-2 line. The quantity stepper is hidden in this mode (the pack
 *    picker IS the quantity).
 * Grind type never changes price either way; it's carried through checkout
 * purely as a prep note for the roastery (see resolveCartLines in
 * src/lib/cart.ts).
 */
export function ProductPurchase({
  bean,
  productName,
  initialVariationId = null,
  initialBrew = null,
}: {
  bean: Bean;
  productName?: string;
  /** Pack asked for by the URL (`?package-size=12g`), already resolved
   *  against this product by the page (see packVariationFromSizeParam).
   *  Null → the usual lightest-bag default. */
  initialVariationId?: number | null;
  /** Optional brew preset from the URL (`?brew=phin|espresso|pourover|coldbrew`). */
  initialBrew?: BrewPreset | null;
}) {
  const { addToBag } = useCart();
  const router = useRouter();
  const { t, locale } = useI18n();
  const localizedPath = useLocalizedPath();
  const initialPrep = initialBrew
    ? BREW_PRESET_DEFAULTS[initialBrew]
    : { grind: DEFAULT_GRIND, roasting: DEFAULT_ROASTING };
  // Both are part of the cart line's identity (see CartItem in
  // CartContext.tsx): the same bean bought as whole bean and as phin filter
  // are two separate lines, each with its own roastery prep note.
  const [grind, setGrind] = useState<GrindType>(initialPrep.grind);
  const [roasting, setRoasting] = useState<RoastType>(initialPrep.roasting);

  const hasVariations = bean.variations.length > 0;
  const sortedVariations = useMemo(
    () => [...bean.variations].sort((a, b) => a.weightGrams - b.weightGrams),
    [bean.variations],
  );
  // The URL's pack wins over the usual default, but only when it really is
  // one of this product's packs: React can reuse this component across a
  // client-side navigation to another product, and a `package-size` left in
  // the address bar must not leave the picker pointing at nothing.
  const requestedVariationId =
    initialVariationId != null
    && sortedVariations.some((v) => v.variationId === initialVariationId)
      ? initialVariationId
      : null;
  const defaultVariationId = useMemo(
    () => requestedVariationId ?? defaultPackVariation(sortedVariations)?.variationId ?? null,
    [sortedVariations, requestedVariationId],
  );

  const [variationId, setVariationId] = useState<number | null>(defaultVariationId);
  // How many bags to add for a real variation — always ≥1, capped at 99
  // (same ceiling as resolveCartLines). Hidden for simple products, where
  // the PACK_OPTIONS picker below already IS the quantity.
  const [quantity, setQuantity] = useState<number>(1);
  const [packSize, setPackSize] = useState<number>(PACK_OPTIONS[0]?.value ?? 1);
  // Product data (and therefore its variations) can change between
  // navigations of this same client component instance (React can reuse
  // this component across a client-side Link to a different product) —
  // reset the selection during render rather than in an effect (the
  // react.dev-recommended "adjusting state when a prop changes" pattern)
  // so it never briefly carries a variation or brew choice from the
  // previous product.
  const [lastBeanId, setLastBeanId] = useState(bean.id);
  const [lastInitialBrew, setLastInitialBrew] = useState<BrewPreset | null>(initialBrew);
  const beanChanged = bean.id !== lastBeanId;
  const brewChanged = initialBrew !== lastInitialBrew;
  if (beanChanged || brewChanged) {
    if (beanChanged) {
      setLastBeanId(bean.id);
      setVariationId(defaultVariationId);
      setQuantity(1);
      setPackSize(PACK_OPTIONS[0]?.value ?? 1);
    }
    if (brewChanged) {
      setLastInitialBrew(initialBrew);
    }
    setGrind(initialPrep.grind);
    setRoasting(initialPrep.roasting);
  }
  const selectedVariation: PackVariation | null =
    sortedVariations.find((v) => v.variationId === variationId) ?? null;
  // A limited pack (e.g. the 10-pack sample promo) cannot be bought in one
  // line beyond what is left — the cart resolver enforces the same ceiling
  // server-side, this only keeps the control honest.
  const maxQuantity = selectedVariation?.stockLeft != null
    ? Math.max(1, selectedVariation.stockLeft)
    : 999;
  const effectiveQuantity = Math.min(quantity, maxQuantity);

  const [justAdded, setJustAdded] = useState(false);
  const [purchaseVisible, setPurchaseVisible] = useState(true);
  const [overlayOpen, setOverlayOpen] = useState(() => hasActiveUiOverlay());
  const purchaseRef = useRef<HTMLDivElement>(null);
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
    const maybeTrack = () => {
      if (lastViewTrackedId.current === bean.id) return;
      if (trackViewItem(beanToGaItem(bean, hasVariations ? quantity : packSize, grind, selectedVariation, roasting))) {
        lastViewTrackedId.current = bean.id;
      }
    };
    const onConsentChange = (event: Event) => {
      if ((event as CustomEvent<"granted" | "denied">).detail === "granted") maybeTrack();
    };
    maybeTrack();
    window.addEventListener("epic:analytics-consent-change", onConsentChange);
    return () => window.removeEventListener("epic:analytics-consent-change", onConsentChange);
  }, [bean, hasVariations, quantity, packSize, grind, roasting, selectedVariation]);

  useEffect(() => {
    return () => {
      if (resetTimer.current) clearTimeout(resetTimer.current);
    };
  }, []);

  useEffect(() => {
    const target = purchaseRef.current;
    if (!target || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => {
      setPurchaseVisible(entry.isIntersecting);
    }, { threshold: 0.05 });
    observer.observe(target);
    return () => observer.disconnect();
  }, [bean.id]);

  useEffect(() => {
    const update = (event: Event) => setOverlayOpen((event as CustomEvent<{ open: boolean }>).detail.open);
    window.addEventListener(UI_OVERLAY_CHANGE_EVENT, update);
    return () => window.removeEventListener(UI_OVERLAY_CHANGE_EVENT, update);
  }, []);

  // The unit price this quantity is actually charged at: the wholesale tier
  // rate for a 1kg line that qualifies, otherwise the variation/bean's own
  // price. Mirrors the resolver + sidebar so the detail page never shows a
  // different number than checkout.
  const baseUnitPrice = hasVariations && selectedVariation
    ? parseVndPrice(selectedVariation.price)
    : parseVndPrice(bean.price);
  const wholesaleUnitPrice = wholesaleTierUnitPrice(bean, selectedVariation?.weightGrams ?? 0, effectiveQuantity);
  const purchaseSummary = getPurchaseSummary({
    beanInStock: bean.inStock,
    hasVariations,
    variation: selectedVariation,
    baseUnitPrice,
    baseWeightGrams: bean.weightGrams,
    simplePackSize: packSize,
    quantity: effectiveQuantity,
    wholesaleUnitPrice,
  });
  const canAdd = purchaseSummary.canAdd;
  const effectiveUnitPrice = purchaseSummary.unitPrice;
  const selectedWeight = purchaseSummary.weightGrams;
  // The "was" price, only when WooCommerce currently has this pack on sale —
  // the EPIC Flash Sale plugin drops the sale price once the promoted stock
  // is gone, so this vanishes on its own.
  const originalPrice = selectedVariation?.regularPrice;
  const discountPercent = selectedVariation?.regularPriceVnd && selectedVariation.regularPriceVnd > effectiveUnitPrice
    ? Math.round((1 - effectiveUnitPrice / selectedVariation.regularPriceVnd) * 100)
    : null;

  function commitToBag(openSidebar: boolean) {
    if (hasVariations && selectedVariation) {
      addToBag(
        bean,
        effectiveQuantity,
        grind,
        roasting,
        {
          variationId: selectedVariation.variationId,
          weightLabel: selectedVariation.weightLabel,
          price: selectedVariation.price,
          weightGrams: selectedVariation.weightGrams,
          stockLeft: selectedVariation.stockLeft,
        },
        { openSidebar },
      );
    } else {
      addToBag(bean, packSize, grind, roasting, null, { openSidebar });
    }
  }

  function handleBuyNow() {
    if (!canAdd) return;
    trackUxClick("add_to_cart", "product_detail", locale);
    commitToBag(false);
    router.push(localizedPath("/checkout"));
  }

  function handleAdd() {
    if (!canAdd) return;
    trackUxClick("add_to_cart", "product_detail", locale);
    commitToBag(true);
    setJustAdded(true);
    if (resetTimer.current) clearTimeout(resetTimer.current);
    resetTimer.current = setTimeout(() => setJustAdded(false), 1500);
  }

  function handleStickyAction() {
    if (!purchaseVisible) {
      purchaseRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    handleAdd();
  }

  const totalPrice = formatVnd(purchaseSummary.total);
  // Sticky bar summary — weight plus the two prep choices, so the mobile bar
  // matches what the main panel has selected.
  const grindOption = GRIND_OPTIONS.find((o) => o.value === grind);
  const roastingOption = ROASTING_OPTIONS.find((o) => o.value === roasting);
  const choiceSummary = [
    selectedWeight >= 1000 ? `${selectedWeight / 1000}kg` : `${selectedWeight}g`,
    hasCoffeePreparationOptions(bean) && grindOption ? t(grindOption.labelKey, grindOption.fallback) : "",
    hasCoffeePreparationOptions(bean) && roastingOption ? t(roastingOption.labelKey, roastingOption.fallback) : "",
  ].filter(Boolean).join(" · ");
  const buyNowLabel = !canAdd
    ? t("coffee.outOfStock")
    : `${t("productDetail.buyNow", "Buy now")} — ${totalPrice}`;
  const addLabel = justAdded
    ? t("coffee.added", "Added ✓")
    : t("coffee.addToBagShort", "Add to bag");

  return (
    <>
    <div ref={purchaseRef} id="product-purchase" className="space-y-5">
      <p className="text-[12px] text-body-muted">{t("retailVat.excludes")}</p>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <div aria-live="polite" className="font-mono text-[26px] tabular-nums text-ink">
          {formatVnd(effectiveUnitPrice)}
        </div>
        {originalPrice && (
          <div className="flex items-baseline gap-2">
            <s className="font-mono text-[14px] tabular-nums text-body-muted decoration-border-strong">
              {originalPrice}
            </s>
            {discountPercent !== null && (
              <span className="rounded-full bg-orange px-2 py-0.5 font-mono text-[10px] tracking-[0.06em] text-white">
                −{discountPercent}%
              </span>
            )}
          </div>
        )}
        <div className="font-mono text-[12px] text-body-muted">
          {t("productDetail.netWeight", "Net weight")}: {selectedWeight >= 1000 ? `${selectedWeight / 1000}kg` : `${selectedWeight}g`}
        </div>
      </div>
      {initialBrew && hasCoffeePreparationOptions(bean) && (
        <p className="rounded-lg border border-border bg-alt/70 px-3.5 py-2.5 text-[13px] leading-[1.45] text-body">
          {t(
            "productDetail.preselectedForBrew",
            "Pre-selected roast & grind for {brew} — adjust anytime.",
          ).replace(
            "{brew}",
            t(`productDetail.brewPresetLabels.${initialBrew}`, initialBrew),
          )}
        </p>
      )}
      {hasCoffeePreparationOptions(bean) && <><div>
        <div className="mb-2 font-mono text-[12px] tracking-[0.08em] text-body-muted uppercase">
          {t("productDetail.grindLabel", "Grind")}
        </div>
        <div className="flex flex-wrap gap-2">
          {GRIND_OPTIONS.map((opt) => (
            <ChoiceChip
              key={opt.value}
              active={grind === opt.value}
              disabled={!bean.inStock}
              onClick={() => setGrind(opt.value)}
            >
              {t(opt.labelKey, opt.fallback)}
            </ChoiceChip>
          ))}
        </div>
      </div>

      <div>
        <div className="mb-2 font-mono text-[12px] tracking-[0.08em] text-body-muted uppercase">
          {t("productDetail.roastingLabel", "Roasting")}
        </div>
        <div className="flex flex-wrap gap-2">
          {ROASTING_OPTIONS.map((opt) => (
            <ChoiceChip
              key={opt.value}
              active={roasting === opt.value}
              disabled={!bean.inStock}
              onClick={() => setRoasting(opt.value)}
            >
              {t(opt.labelKey, opt.fallback)}
            </ChoiceChip>
          ))}
        </div>
      </div>

      </>}

      {hasVariations ? (
        <div>
          <div className="mb-2 font-mono text-[12px] tracking-[0.08em] text-body-muted uppercase">
            {t("productDetail.packLabel", "Pack size")}
          </div>
          <div className="flex flex-wrap gap-2">
            {sortedVariations.map((v) => (
              <ChoiceChip
                key={v.variationId}
                active={variationId === v.variationId}
                disabled={!bean.inStock || !v.inStock}
                title={v.inStock ? undefined : t("coffee.outOfStock")}
                onClick={() => {
                  setVariationId(v.variationId);
                  // A limited pack caps the line, so keep the stepper in range
                  // when switching from a bigger pack (e.g. 50 × 1kg → 12g).
                  const cap = v.stockLeft;
                  if (cap != null) setQuantity((q) => Math.min(q, Math.max(1, cap)));
                }}
              >
                {v.weightLabel} · {v.price}
              </ChoiceChip>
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
                <ChoiceChip
                  key={opt.value}
                  active={packSize === opt.value}
                  disabled={!bean.inStock || !opt.enabled}
                  title={opt.enabled ? undefined : t("productDetail.packComingSoon", "Coming soon")}
                  onClick={() => setPackSize(opt.value)}
                >
                  {t(opt.labelKey, opt.fallback)}
                </ChoiceChip>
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
            <QuantityStepper
              value={effectiveQuantity}
              onChange={setQuantity}
              max={maxQuantity}
              mode="retail"
              decreaseLabel={t("productDetail.decrement", "Decrease quantity")}
              increaseLabel={t("productDetail.increment", "Increase quantity")}
              quantityLabel={t("productDetail.quantityLabel", "Quantity")}
            />
            {isOneKgSelected && (
              <div className="flex gap-1" aria-label={t("productDetail.bulkQuantity", "Bulk quantity shortcuts")}>
                {[5, 10].map((step) => (
                  <button
                    key={step}
                    type="button"
                    onClick={() => setQuantity(Math.min(maxQuantity, effectiveQuantity + step))}
                    aria-label={t("productDetail.addQuantity", "Add {} bags").replace("{}", String(step))}
                    className="min-h-11 min-w-11 rounded-full border border-border-strong px-2 font-mono text-[12px] text-body transition-colors hover:border-ink hover:text-ink"
                  >+{step}</button>
                ))}
              </div>
            )}
            <span className="font-mono text-[12px] text-body-muted">
              × {formatVnd(effectiveUnitPrice)} = {formatVnd(effectiveUnitPrice * effectiveQuantity)}
            </span>
          </div>
          {/* Why the + button stops: a limited pack is capped by its real
              remaining stock (see PackVariation.stockLeft). */}
          {maxQuantity < 999 && (
            <p className="mt-2 font-mono text-[11px] text-body-muted">
              {t("productDetail.stockLeft", "Only {} packs left").replace("{}", String(maxQuantity))}
            </p>
          )}
        </div>
      )}

      <div className="flex flex-col gap-3 sm:flex-row">
        <button
          type="button"
          onClick={handleBuyNow}
          disabled={!canAdd}
          aria-live="polite"
          className="inline-flex min-h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-full bg-orange px-7 py-[15px] text-[13px] font-medium tracking-[0.08em] text-white uppercase transition-all duration-200 hover:bg-orange-dark active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-alt disabled:text-body-muted"
        >
          {buyNowLabel}
        </button>
        {canAdd && (
          <button
            type="button"
            onClick={handleAdd}
            aria-live="polite"
            className={`inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-full border-[1.5px] px-7 py-[15px] text-[13px] font-medium tracking-[0.08em] uppercase transition-all duration-200 active:scale-[0.98] sm:shrink-0 ${
              justAdded
                ? "border-ink bg-ink text-kraft"
                : "border-ink bg-transparent text-ink hover:bg-ink hover:text-kraft"
            }`}
          >
            {addLabel}
          </button>
        )}
      </div>
      {!bean.inStock && (
        <Link
          href={`/${locale}/contact`}
          className="inline-flex min-h-11 w-full items-center justify-center text-[13px] text-body underline decoration-border-strong underline-offset-4 transition-colors hover:text-orange"
        >{t("productDetail.contactStock", "Ask us when it will be back")}</Link>
      )}
    </div>
    <div
      className={`fixed inset-x-0 bottom-0 z-40 border-t border-border bg-kraft/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-8px_28px_rgba(26,21,18,0.12)] backdrop-blur-md transition-transform duration-200 md:hidden ${purchaseVisible || overlayOpen ? "pointer-events-none translate-y-full" : "translate-y-0"}`}
      aria-hidden={purchaseVisible || overlayOpen}
      inert={purchaseVisible || overlayOpen}
      data-epic-sticky-purchase-bar
    >
      <div className="mx-auto flex max-w-xl items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="truncate font-display text-[14px] text-ink">{productName ?? bean.name}</div>
          <div className="truncate font-mono text-[12px] tabular-nums text-body-muted">
            {formatVnd(effectiveUnitPrice)} · {choiceSummary}
            <span className="block">{t("retailVat.excludes")}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={handleStickyAction}
          disabled={!canAdd}
          className="min-h-12 shrink-0 rounded-full bg-orange px-5 text-[12px] tracking-[0.04em] text-white uppercase transition-colors hover:bg-orange-dark disabled:cursor-not-allowed disabled:bg-alt disabled:text-body-muted"
        >{!canAdd ? t("coffee.outOfStock") : purchaseVisible ? t("productDetail.addToBag", "Add to bag") : t("productDetail.chooseOptions", "Choose options")}</button>
      </div>
    </div>
    </>
  );
}

/** One selectable pill in the Grind / Roasting / Pack-size rows. A single
 *  definition keeps the three rows' active, hover and disabled treatments
 *  identical — the same reasoning behind CartSidebar's old ChipButton, which
 *  this replaces now that options live on the product page. */
function ChoiceChip({
  active,
  disabled,
  title,
  onClick,
  children,
}: {
  active?: boolean;
  disabled?: boolean;
  title?: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-pressed={active}
      className={`cursor-pointer rounded-full border px-4 py-2 text-[13px] transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
        active
          ? "border-ink bg-ink text-kraft"
          : "border-border-strong text-ink hover:border-ink"
      }`}
    >
      {children}
    </button>
  );
}
