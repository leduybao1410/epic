"use client";

import { hasCoffeePreparationOptions } from "@/lib/product-preparation";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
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

const subscribeToNothing = () => () => {};
const getClientPortalReady = () => true;
const getServerPortalReady = () => false;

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
}: {
  bean: Bean;
  open: boolean;
  onClose: () => void;
  /** GA4 item_list_name — which homepage section this modal was opened from. */
  listName?: string;
}) {
  const { addToBag } = useCart();
  const { t, locale, translations } = useI18n();
  const copy = localizedProductCopy(bean, translations, t, locale);
  const localizedPath = useLocalizedPath();
  const [grind, setGrind] = useState<GrindType>(DEFAULT_GRIND);
  const [roasting, setRoasting] = useState<RoastType>(DEFAULT_ROASTING);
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
  if (bean.id !== lastBeanId) {
    setLastBeanId(bean.id);
    setSelectedImage(0);
    setZoomOpen(false);
    setQuantity(1);
    setLoadedVariations(bean.variations);
    setSelectedVariationId(defaultPackVariation(bean.variations)?.variationId ?? null);
    setVariationStatus(bean.variations.length > 0 ? "ready" : "idle");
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

  function handleAdd() {
    if (!bean.inStock || (productType === "unknown") ||
      (productType === "variable" && (!selectedVariation || !selectedVariation.inStock))) return;
    trackUxClick("add_to_cart", "quick_view", locale);
    if (productType === "variable" && selectedVariation) {
      addToBag(bean, effectiveQuantity, grind, roasting, selectedVariation);
    } else {
      addToBag(bean, quantity, grind, roasting);
    }
    // addToBag opens the bag sheet, which sits below this dialog (z-200 vs
    // z-210) — close the quick view so the sheet is what the customer sees
    // confirming the add, instead of two stacked modals.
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
  const addLabel = !canAdd
    ? t("coffee.outOfStock")
    : `${t("productDetail.addToBag", "Add to bag")} — ${totalPrice}`;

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
        className={`relative flex max-h-[calc(100dvh-2rem)] w-full max-w-[560px] flex-col gap-6 overflow-y-auto overscroll-contain rounded-2xl bg-kraft p-6 shadow-2xl transition-all duration-300 ease-out sm:flex-row sm:max-w-[760px] sm:p-7 ${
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

        <div className="w-full shrink-0 self-start sm:w-[400px]">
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
                  sizes="(max-width: 640px) 100vw, 400px"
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
          <div className="font-mono text-[11px] tracking-[0.12em] text-orange-dark">
            {bean.origin}
          </div>
          <div className="mt-1 font-display text-[26px] leading-tight">{copy.name}</div>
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
          <div className="mt-2 text-[13px] leading-[1.5] text-body-muted">
            {copy.notes}
          </div>

          {hasCoffeePreparationOptions(bean) && <><div className="mt-4">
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
                  className={`min-h-11 cursor-pointer rounded-full border px-4 py-2 text-[12px] transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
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
                  className={`min-h-11 cursor-pointer rounded-full border px-4 py-2 text-[12px] transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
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

          {productType === "variable" && (
            <div className="mt-3">
              <div className="mb-2 font-mono text-[11px] tracking-[0.08em] text-body-muted uppercase">
                {t("productDetail.packLabel", "Pack size")}
              </div>
              {variationsLoading && <p role="status" className="text-[13px] text-body-muted">{t("productDetail.optionsLoading", "Loading prices…")}</p>}
              {variationStatus === "error" && (
                <div role="alert" className="space-y-2 text-[13px] text-orange-dark">
                  <p>{t("productDetail.optionsLoadError", "Could not load pack prices.")}</p>
                  <button type="button" onClick={() => { trackUxClick("retry_variations", "quick_view", locale); setVariationStatus("idle"); setRetryKey((key) => key + 1); }} className="min-h-11 rounded-full border border-border-strong px-4 underline">{t("checkout.retry", "Try again")}</button>
                </div>
              )}
              {variationStatus === "ready" && sortedVariations.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {sortedVariations.map((variation) => (
                    <button key={variation.variationId} type="button" onClick={() => { setSelectedVariationId(variation.variationId); const cap = variation.stockLeft; if (cap != null) setQuantity((q) => Math.min(q, Math.max(1, cap))); }} disabled={!variation.inStock} aria-pressed={selectedVariationId === variation.variationId} className={`min-h-11 cursor-pointer rounded-full border px-4 py-2 text-[12px] transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${selectedVariationId === variation.variationId ? "border-ink bg-ink text-kraft" : "border-border-strong text-ink hover:border-ink"}`}>
                      {variation.weightLabel} · {formatVnd(parseVndPrice(variation.price))}
                      {!variation.inStock ? ` · ${t("coffee.outOfStock")}` : ""}
                    </button>
                  ))}
                </div>
              )}
              {variationStatus === "ready" && sortedVariations.length === 0 && <p className="text-[13px] text-body-muted">{t("productDetail.optionsUnavailable", "No pack sizes are available. View the product details for help.")}</p>}
            </div>
          )}
          {productType === "unknown" && <p className="mt-3 text-[13px] text-body-muted">{t("productDetail.optionsUnavailable", "View the product details to confirm available options.")}</p>}

          <div className="mt-3">
            <div className="mb-2 font-mono text-[11px] tracking-[0.08em] text-body-muted uppercase">
              {t("productDetail.quantityLabel", "Quantity")}
            </div>
            <QuantityStepper value={effectiveQuantity} onChange={setQuantity} max={maxQuantity} />
            <p className="mt-1 text-[12px] text-body-muted">
              {productType === "variable" && selectedVariation
                ? `${selectedVariation.weightLabel} × ${effectiveQuantity} · ${formatWeight(purchaseSummary.weightGrams)}`
                : `${formatWeight(bean.weightGrams)} × ${quantity} · ${formatWeight(purchaseSummary.weightGrams)}`}
            </p>
            {maxQuantity < 999 && (
              <p className="mt-1 font-mono text-[11px] text-body-muted">
                {t("productDetail.stockLeft", "Only {} packs left").replace("{}", String(maxQuantity))}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={handleAdd}
            disabled={!canAdd}
            aria-live="polite"
            className="mt-5 inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-orange px-6 py-[13px] text-[13px] tracking-[0.08em] text-white uppercase transition-all duration-200 hover:opacity-90 active:scale-95 disabled:cursor-not-allowed disabled:bg-alt disabled:text-body-muted"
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
