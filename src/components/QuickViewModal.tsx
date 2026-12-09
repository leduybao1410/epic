"use client";

import { hasCoffeePreparationOptions } from "@/lib/product-preparation";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ReliableImage } from "@/components/ReliableImage";
import type { Bean, GrindType, PackVariation, RoastType } from "@/lib/data";
import { DEFAULT_GRIND, DEFAULT_ROASTING, GRIND_OPTIONS, ROASTING_OPTIONS, defaultPackVariation, wholesaleTierUnitPrice } from "@/lib/data";
import { useCart } from "@/components/CartContext";
import { QuantityStepper } from "@/components/QuantityStepper";
import { useI18n } from "@/i18n/use-locale";
import { useLocalizedPath } from "@/hooks/useLocalizedPath";
import { formatVnd, parseVndPrice } from "@/lib/currency";
import { ANALYTICS_CONSENT_EVENT, beanToGaItem, trackSelectItem, trackUxClick, trackViewItem } from "@/lib/analytics";
import { localizedProductCopy } from "@/lib/product-copy";
import { fetchProductVariations } from "@/lib/product-variations-client";
import { formatWeight, getPurchaseSummary, resolveProductType } from "@/lib/product-purchase-model";
import { setUiOverlayActive } from "@/lib/ui-overlays";
import { BREW_PARAM, BREW_PRESET_DEFAULTS, type BrewPreset } from "@/lib/coffee-recommendations";

const subscribeToNothing = () => () => {};
const getClientPortalReady = () => true;
const getServerPortalReady = () => false;

function resolveBrewDefaults(defaultBrew?: BrewPreset | null): { grind: GrindType; roasting: RoastType } {
  return defaultBrew
    ? BREW_PRESET_DEFAULTS[defaultBrew]
    : { grind: DEFAULT_GRIND, roasting: DEFAULT_ROASTING };
}

/**
 * Quick view purchase modal — opened by touch or click from a product card.
 * Mirrors ProductPurchase.tsx's grind/pack/add-to-bag logic (product detail
 * page) in a compact dialog: no gallery, description or related products,
 * just enough to add the right line to the bag. "View full details" links
 * out to the real product detail page for anyone who wants the complete
 * picture.
 *
 * Variable products load their real WooCommerce options only when this modal
 * opens. Simple products use the selected number of base-size bags.
 *
 * Kept mounted (one per HomeProductCard) rather than conditionally rendered
 * so it can fade/scale in and out, the same pattern CartSidebar.tsx uses for
 * its slide-up transition.
 */
export function QuickViewModal({
  bean,
  open,
  onClose,
  listName = "homepage",
  defaultBrew = null,
}: {
  bean: Bean;
  open: boolean;
  onClose: () => void;
  /** GA4 item_list_name — which homepage section this modal was opened from. */
  listName?: string;
  /** Optional brew preset used to pre-select roast & grind when opening. */
  defaultBrew?: BrewPreset | null;
}) {
  const { addToBag } = useCart();
  const router = useRouter();
  const { t, locale, translations } = useI18n();
  const copy = localizedProductCopy(bean, translations, t, locale);
  const localizedPath = useLocalizedPath();
  const initialPrep = resolveBrewDefaults(defaultBrew);
  const [grind, setGrind] = useState<GrindType>(initialPrep.grind);
  const [roasting, setRoasting] = useState<RoastType>(initialPrep.roasting);
  const [quantity, setQuantity] = useState(1);
  const [loadedVariations, setLoadedVariations] = useState<PackVariation[]>(bean.variations);
  const [selectedVariationId, setSelectedVariationId] = useState<number | null>(
    defaultPackVariation(bean.variations)?.variationId ?? null,
  );
  const [variationStatus, setVariationStatus] = useState<"idle" | "ready" | "error">(
    bean.variations.length > 0 ? "ready" : "idle",
  );
  const [retryKey, setRetryKey] = useState(0);
  const [selectedImage, setSelectedImage] = useState(0);
  const [zoomOpen, setZoomOpen] = useState(false);
  const portalReady = useSyncExternalStore(
    subscribeToNothing,
    getClientPortalReady,
    getServerPortalReady,
  );
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const prevOpenRef = useRef(false);
  const openSessionRef = useRef(0);
  const trackedSessionRef = useRef(0);
  const productType = resolveProductType(bean.productType, bean.variations.length);
  const [lastBeanId, setLastBeanId] = useState(bean.id);
  const [lastOpen, setLastOpen] = useState(open);
  const beanChanged = bean.id !== lastBeanId;
  const justOpened = open && !lastOpen;
  if (beanChanged || open !== lastOpen) {
    if (beanChanged) {
      setLastBeanId(bean.id);
      setSelectedImage(0);
      setZoomOpen(false);
      setQuantity(1);
      setLoadedVariations(bean.variations);
      setSelectedVariationId(defaultPackVariation(bean.variations)?.variationId ?? null);
      setVariationStatus(bean.variations.length > 0 ? "ready" : "idle");
    }
    if (open !== lastOpen) {
      setLastOpen(open);
    }
    if (beanChanged || justOpened) {
      const nextPrep = resolveBrewDefaults(defaultBrew);
      setGrind(nextPrep.grind);
      setRoasting(nextPrep.roasting);
    }
  }
  const sortedVariations = useMemo(
    () => [...loadedVariations].sort((a, b) => a.weightGrams - b.weightGrams),
    [loadedVariations],
  );
  const selectedVariation = sortedVariations.find((v) => v.variationId === selectedVariationId) ?? null;
  // A limited pack (e.g. a 10-pack sample promo) caps how many can go in one
  // line; the cart resolver re-checks the same ceiling server-side.
  const maxQuantity = selectedVariation?.stockLeft != null
    ? Math.max(1, selectedVariation.stockLeft)
    : 999;
  const effectiveQuantity = Math.min(quantity, maxQuantity);

  // Same fallback as the product detail page's galleryImages: prefer the
  // full images[] from WooCommerce, fall back to the single `image` field.
  const galleryImages = bean.images.length > 0 ? bean.images : bean.image ? [bean.image] : [];
  const activeImage = galleryImages[selectedImage] ?? bean.image ?? null;

  useEffect(() => {
    if (!open || productType !== "variable" || bean.variations.length > 0) return;
    let cancelled = false;
    fetchProductVariations(bean.id).then((variations) => {
      if (cancelled) return;
      const sorted = [...variations].sort((a, b) => a.weightGrams - b.weightGrams);
      setLoadedVariations(sorted);
      setSelectedVariationId(defaultPackVariation(sorted)?.variationId ?? null);
      setVariationStatus("ready");
    }).catch(() => {
      if (!cancelled) setVariationStatus("error");
    });
    return () => { cancelled = true; };
  }, [bean.id, bean.variations, open, productType, retryKey]);

  // Record the current quick view once per opening. A late consent grant
  // records the state the customer is viewing, never pre-consent history.
  useEffect(() => {
    if (open && !prevOpenRef.current) {
      openSessionRef.current += 1;
    }
    prevOpenRef.current = open;
    const trackCurrentView = () => {
      if (!open || trackedSessionRef.current === openSessionRef.current) return;
      if (productType === "variable" && variationStatus !== "ready") return;
      const accepted = trackSelectItem(beanToGaItem(bean), listName) && trackViewItem(
        beanToGaItem(bean, quantity, grind, selectedVariation, roasting),
      );
      if (accepted) trackedSessionRef.current = openSessionRef.current;
    };
    trackCurrentView();
    const onConsentChange = (event: Event) => {
      if ((event as CustomEvent<"granted" | "denied">).detail === "granted") trackCurrentView();
    };
    window.addEventListener(ANALYTICS_CONSENT_EVENT, onConsentChange);
    return () => window.removeEventListener(ANALYTICS_CONSENT_EVENT, onConsentChange);
  }, [open, bean, listName, quantity, grind, selectedVariation, roasting, productType, variationStatus]);

  useEffect(() => {
    if (!open) return;
    setUiOverlayActive(`quick-view-${bean.id}`, true);
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();
    return () => {
      setUiOverlayActive(`quick-view-${bean.id}`, false);
      document.body.style.overflow = "";
    };
  }, [bean.id, open]);

  function handleClose() {
    setZoomOpen(false);
    onClose();
  }

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (zoomOpen) setZoomOpen(false);
        else onClose();
        return;
      }
      if (e.key !== "Tab" || zoomOpen) return;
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
  }, [open, onClose, zoomOpen]);

  function commitToBag(openSidebar: boolean) {
    if (productType === "variable" && selectedVariation) {
      addToBag(bean, effectiveQuantity, grind, roasting, selectedVariation, { openSidebar });
    } else {
      addToBag(bean, quantity, grind, roasting, null, { openSidebar });
    }
  }

  function handleBuyNow() {
    if (!canAdd) return;
    trackUxClick("add_to_cart", "quick_view", locale);
    commitToBag(false);
    setZoomOpen(false);
    onClose();
    router.push(localizedPath("/checkout"));
  }

  function handleAdd() {
    if (!canAdd) return;
    trackUxClick("add_to_cart", "quick_view", locale);
    commitToBag(true);
    // addToBag opens the bag sheet, which sits below this dialog (z-200 vs
    // z-210) — close the quick view so the sheet is what the customer sees
    // confirming the add, instead of two stacked modals.
    setZoomOpen(false);
    onClose();
  }

  const purchaseSummary = getPurchaseSummary({
    beanInStock: bean.inStock,
    hasVariations: productType === "variable",
    variation: selectedVariation,
    baseUnitPrice: parseVndPrice(bean.price),
    baseWeightGrams: bean.weightGrams,
    simplePackSize: productType === "simple" ? quantity : 1,
    quantity: productType === "simple" ? 1 : effectiveQuantity,
    wholesaleUnitPrice: wholesaleTierUnitPrice(bean, selectedVariation?.weightGrams ?? 0, effectiveQuantity),
  });
  const totalPrice = formatVnd(purchaseSummary.total);
  const originalPrice = selectedVariation?.regularPrice;
  const discountPercent = selectedVariation?.regularPriceVnd && selectedVariation.regularPriceVnd > purchaseSummary.unitPrice
    ? Math.round((1 - purchaseSummary.unitPrice / selectedVariation.regularPriceVnd) * 100)
    : null;
  const variationsLoading = open && productType === "variable" && variationStatus === "idle";
  const canAdd = productType !== "unknown" &&
    (productType !== "variable" || variationStatus === "ready") && purchaseSummary.canAdd;
  const buyNowLabel = !canAdd
    ? t("coffee.outOfStock")
    : `${t("productDetail.buyNow", "Buy now")} — ${totalPrice}`;
  const detailPath = defaultBrew
    ? `${localizedPath(`/coffee/${bean.slug}`)}?${BREW_PARAM}=${encodeURIComponent(defaultBrew)}`
    : localizedPath(`/coffee/${bean.slug}`);

  // Product cards can live inside `content-visibility: auto` sections, which
  // create a containing block for fixed descendants. Render both dialogs at
  // document.body so their viewport positioning and backdrop are unaffected.
  if (!portalReady || !open) return null;

  return createPortal((
    <div
      className={`fixed inset-0 z-[210] flex items-center justify-center p-4 ${
        open ? "" : "pointer-events-none"
      }`}
      aria-hidden={!open}
      inert={!open}
    >
      <div
        onClick={handleClose}
        aria-hidden="true"
        className={`absolute inset-0 bg-ink/50 transition-opacity duration-300 ${
          open ? "opacity-100" : "opacity-0"
        }`}
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={copy.name}
        className={`relative flex max-h-[calc(100dvh-2rem)] w-full max-w-[560px] flex-col gap-5 overflow-y-auto overscroll-contain rounded-2xl bg-kraft px-6 pt-6 pb-0 shadow-2xl transition-all duration-300 ease-out sm:flex-row sm:max-w-[820px] sm:gap-6 sm:px-7 sm:pt-7 sm:pb-0 ${
          open ? "translate-y-0 scale-100 opacity-100" : "translate-y-3 scale-95 opacity-0"
        }`}
      >
        <button
          ref={closeButtonRef}
          type="button"
          onClick={handleClose}
          aria-label={t("nav.closeMenu", "Close")}
          className="absolute top-4 right-4 z-10 flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-kraft/90 text-ink"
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

        <div className="w-full shrink-0 self-start sm:w-[360px] sm:pb-7">
          <div
            className={`relative aspect-square w-full overflow-hidden rounded-xl font-mono text-[12px] text-muted ${
              activeImage ? "" : "flex items-center justify-center bg-alt"
            }`}
            style={{ opacity: bean.inStock ? 1 : 0.5 }}
          >
            {activeImage ? (
              <>
                <ReliableImage
                  src={activeImage}
                  alt={copy.name}
                  fill
                  sizes="(max-width: 640px) 100vw, 360px"
                  className="object-cover"
                />
                <button
                  type="button"
                  onClick={() => setZoomOpen(true)}
                  aria-label={t("productDetail.zoomImage", "Zoom in")}
                  className="absolute top-2 right-2 z-10 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-kraft/90 text-ink transition-colors hover:bg-kraft"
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
                    <circle cx="11" cy="11" r="7" />
                    <line x1="21" y1="21" x2="16.65" y2="16.65" />
                    <line x1="11" y1="8" x2="11" y2="14" />
                    <line x1="8" y1="11" x2="14" y2="11" />
                  </svg>
                </button>
              </>
            ) : (
              <span>[ bag — {copy.name} ]</span>
            )}
          </div>

          {galleryImages.length > 1 && (
            <div className="mt-3 grid grid-cols-4 gap-2">
              {galleryImages.map((src, i) => (
                <button
                  key={src}
                  type="button"
                  onClick={() => setSelectedImage(i)}
                  aria-label={`${copy.name} — photo ${i + 1}`}
                  aria-pressed={i === selectedImage}
                  className={`relative aspect-square cursor-pointer overflow-hidden rounded-lg border transition-colors ${
                    i === selectedImage ? "border-ink" : "border-border hover:border-border-strong"
                  }`}
                >
                  <ReliableImage src={src} alt="" fill sizes="25vw" className="object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex min-w-0 flex-1 flex-col">
          <div className="pr-10 font-mono text-[11px] tracking-[0.12em] text-orange-dark">
            {bean.origin}
          </div>
          <div className="mt-1 pr-8 font-display text-[25px] leading-tight">{copy.name}</div>
          <div className="mt-1 flex items-baseline gap-2 font-mono text-[15px]">
            <span>{formatVnd(purchaseSummary.unitPrice)}</span>
            {originalPrice && (
              <>
                <s className="text-[12px] text-body-muted decoration-border-strong">{originalPrice}</s>
                {discountPercent !== null && (
                  <span className="rounded-full bg-orange px-2 py-0.5 text-[10px] text-white">−{discountPercent}%</span>
                )}
              </>
            )}
          </div>
          <div className="mt-1.5 text-[13px] leading-[1.45] text-body-muted">
            {copy.notes}
          </div>

          {productType === "variable" && (
            <div className="mt-3">
              <div className="mb-1.5 font-mono text-[11px] tracking-[0.08em] text-body-muted uppercase">
                {t("productDetail.packLabel", "Pack size")}
              </div>
              {variationsLoading && <p role="status" className="text-[13px] text-body-muted">{t("productDetail.optionsLoading", "Loading prices…")}</p>}
              {variationStatus === "error" && (
                <div role="alert" className="space-y-2 text-[13px] text-orange-dark">
                  <p>{t("productDetail.optionsLoadError", "Could not load pack prices.")}</p>
                  <button type="button" onClick={() => { trackUxClick("retry_variations", "quick_view", locale); setVariationStatus("idle"); setRetryKey((key) => key + 1); }} className="min-h-10 rounded-full border border-border-strong px-4 underline">{t("checkout.retry", "Try again")}</button>
                </div>
              )}
              {variationStatus === "ready" && sortedVariations.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {sortedVariations.map((variation) => (
                    <button key={variation.variationId} type="button" onClick={() => { setSelectedVariationId(variation.variationId); const cap = variation.stockLeft; if (cap != null) setQuantity((q) => Math.min(q, Math.max(1, cap))); }} disabled={!variation.inStock} aria-pressed={selectedVariationId === variation.variationId} className={`min-h-10 cursor-pointer rounded-full border px-3.5 py-1.5 text-[12px] transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${selectedVariationId === variation.variationId ? "border-ink bg-ink text-kraft" : "border-border-strong text-ink hover:border-ink"}`}>
                      {variation.weightLabel} · {formatVnd(parseVndPrice(variation.price))}
                      {!variation.inStock ? ` · ${t("coffee.outOfStock")}` : ""}
                    </button>
                  ))}
                </div>
              )}
              {variationStatus === "ready" && sortedVariations.length === 0 && <p className="text-[13px] text-body-muted">{t("productDetail.optionsUnavailable", "No pack sizes are available. View the product details for help.")}</p>}
            </div>
          )}
          {productType === "unknown" && <p className="mt-2.5 text-[13px] text-body-muted">{t("productDetail.optionsUnavailable", "View the product details to confirm available options.")}</p>}

          {defaultBrew && hasCoffeePreparationOptions(bean) && (
            <p className="mt-2.5 rounded-lg border border-border bg-alt/70 px-3 py-1.5 text-[12px] leading-[1.4] text-body">
              {t(
                "productDetail.preselectedForBrew",
                "Pre-selected roast & grind for {brew} — adjust anytime.",
              ).replace(
                "{brew}",
                t(`productDetail.brewPresetLabels.${defaultBrew}`, defaultBrew),
              )}
            </p>
          )}

          {hasCoffeePreparationOptions(bean) && <>
            <div className="mt-2.5">
              <div className="mb-1.5 font-mono text-[11px] tracking-[0.08em] text-body-muted uppercase">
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
                    className={`min-h-10 cursor-pointer rounded-full border px-3.5 py-1.5 text-[12px] transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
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

            <div className="mt-2.5">
              <div className="mb-1.5 font-mono text-[11px] tracking-[0.08em] text-body-muted uppercase">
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
                    className={`min-h-10 cursor-pointer rounded-full border px-3.5 py-1.5 text-[12px] transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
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
          </>}

          <div className="mt-2.5">
            <div className="mb-1.5 font-mono text-[11px] tracking-[0.08em] text-body-muted uppercase">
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
              <p className="text-[12px] text-body-muted">
                {productType === "variable" && selectedVariation
                  ? `${selectedVariation.weightLabel} × ${effectiveQuantity} · ${formatWeight(purchaseSummary.weightGrams)}`
                  : `${formatWeight(bean.weightGrams)} × ${quantity} · ${formatWeight(purchaseSummary.weightGrams)}`}
              </p>
            </div>
            {maxQuantity < 999 && (
              <p className="mt-1 font-mono text-[11px] text-body-muted">
                {t("productDetail.stockLeft", "Only {} packs left").replace("{}", String(maxQuantity))}
              </p>
            )}
          </div>

          <div className="sticky bottom-0 -mx-1 mt-4 border-t border-border bg-kraft px-1 pt-3 pb-6 sm:pb-7">
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={handleBuyNow}
                disabled={!canAdd}
                aria-live="polite"
                className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-orange px-6 py-2.5 text-[13px] font-medium tracking-[0.08em] text-white uppercase transition-all duration-200 hover:bg-orange-dark active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-alt disabled:text-body-muted"
              >
                {buyNowLabel}
              </button>
              {canAdd && (
                <button
                  type="button"
                  onClick={handleAdd}
                  className="inline-flex min-h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-full border-[1.5px] border-ink bg-transparent px-6 py-2 text-[12px] font-medium tracking-[0.08em] text-ink uppercase transition-colors duration-200 hover:bg-ink hover:text-kraft active:scale-[0.98]"
                >
                  {t("coffee.addToBagShort", "Add to bag")}
                </button>
              )}
            </div>

            <Link
              href={detailPath}
              onClick={onClose}
              className="mt-2.5 inline-block text-[12px] tracking-[0.06em] text-orange-dark uppercase hover:text-ink"
            >
              {t("coffee.viewFullDetails", "View full details →")}
            </Link>
          </div>
        </div>
      </div>

      {/* Full-size image lightbox, opened via the zoom button on the main
          photo. Sits above the quick-view dialog itself (z-[220] > z-[210]). */}
      {zoomOpen && activeImage && (
        <div
          className="fixed inset-0 z-[220] flex items-center justify-center p-6"
          role="dialog"
          aria-modal="true"
          aria-label={copy.name}
        >
          <div
            onClick={() => setZoomOpen(false)}
            aria-hidden="true"
            className="absolute inset-0 bg-ink/80"
          />
          <div className="relative aspect-square w-full max-w-[min(90vw,720px)]">
            <ReliableImage
              src={activeImage}
              alt={copy.name}
              fill
              sizes="90vw"
              className="rounded-xl object-contain"
            />
          </div>
          <button
            type="button"
            onClick={() => setZoomOpen(false)}
            aria-label={t("nav.closeMenu", "Close")}
            className="absolute top-4 right-4 z-10 flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-kraft/90 text-ink"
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
        </div>
      )}
    </div>
  ), document.body);
}
