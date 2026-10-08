"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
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
import { localizedProductCopy } from "@/lib/product-copy";

const subscribeToNothing = () => () => {};
const getClientPortalReady = () => true;
const getServerPortalReady = () => false;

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
  const { t, locale, translations } = useI18n();
  const copy = localizedProductCopy(bean, translations, t, locale);
  const localizedPath = useLocalizedPath();
  const [grind, setGrind] = useState<GrindType>(DEFAULT_GRIND);
  const [roasting, setRoasting] = useState<RoastType>(DEFAULT_ROASTING);
  const [packSize, setPackSize] = useState<number>(PACK_OPTIONS[0]?.value ?? 1);
  const [justAdded, setJustAdded] = useState(false);
  const [selectedImage, setSelectedImage] = useState(0);
  const [zoomOpen, setZoomOpen] = useState(false);
  const portalReady = useSyncExternalStore(
    subscribeToNothing,
    getClientPortalReady,
    getServerPortalReady,
  );
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevOpenRef = useRef(false);

  // Same fallback as the product detail page's galleryImages: prefer the
  // full images[] from WooCommerce, fall back to the single `image` field.
  const galleryImages = bean.images.length > 0 ? bean.images : bean.image ? [bean.image] : [];
  const activeImage = galleryImages[selectedImage] ?? bean.image ?? null;

  // Reset back to the primary photo each time a different product opens.
  useEffect(() => {
    setSelectedImage(0);
    setZoomOpen(false);
  }, [bean.slug]);

  useEffect(() => {
    if (!open) setZoomOpen(false);
  }, [open]);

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
      if (e.key !== "Escape") return;
      if (zoomOpen) setZoomOpen(false);
      else onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose, zoomOpen]);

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

  // Product cards can live inside `content-visibility: auto` sections, which
  // create a containing block for fixed descendants. Render both dialogs at
  // document.body so their viewport positioning and backdrop are unaffected.
  if (!portalReady) return null;

  return createPortal((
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
        aria-label={copy.name}
        className={`relative flex max-h-[calc(100dvh-2rem)] w-full max-w-[560px] flex-col gap-6 overflow-y-auto overscroll-contain rounded-2xl bg-kraft p-6 shadow-2xl transition-all duration-300 ease-out sm:flex-row sm:max-w-[760px] sm:p-7 ${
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

        <div className="w-full shrink-0 self-start sm:w-[400px]">
          <div
            className={`relative aspect-square w-full overflow-hidden rounded-xl font-mono text-[12px] text-muted ${
              activeImage ? "" : "flex items-center justify-center bg-alt"
            }`}
            style={{ opacity: bean.inStock ? 1 : 0.5 }}
          >
            {activeImage ? (
              <>
                <Image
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
                  <Image src={src} alt="" fill sizes="25vw" className="object-cover" />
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
          <div className="mt-1 font-mono text-[15px]">{bean.price}</div>
          <div className="mt-2 text-[13px] leading-[1.5] text-body-muted">
            {copy.notes}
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
            <Image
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
        </div>
      )}
    </div>
  ), document.body);
}
