"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useRef } from "react";
import { localizePath } from "@/i18n/paths";
import { useI18n } from "@/i18n/use-locale";
import type { Locale } from "@/i18n/types";
import { flashSalePackSizeQuery, type FlashSaleOffer } from "@/lib/flash-sale";
import { flashSalePromotion, rememberPromotionExposure } from "@/lib/promotion";
import { trackPromotionDismiss, trackPromotionSelect } from "@/lib/analytics";
import { trackPromotionViewOnce } from "@/components/PromotionTracking";
import { setUiOverlayActive } from "@/lib/ui-overlays";

/**
 * Homepage flash-sale popup.
 *
 * The artwork is the campaign poster from `scripts/social-posts` — the same
 * file published to social, copied to `public/assets/promotions/` so the shop
 * and the social posts cannot say different things. Everything except the
 * picture comes from WooCommerce through `resolveFlashSaleOffer`, so the popup
 * disappears on its own when the promoted packs sell out.
 *
 * Shown at most once per visitor per day: the sale runs for a few days and a
 * hard "once ever" would hide it from someone who came back to buy. Storage is
 * keyed by the offer's variation and the local date.
 *
 * The CTA carries `?package-size=<offer.weightLabel>` so the product page
 * opens on the pack the artwork advertises (the 12g sample) rather than its
 * default 250g bag — see packVariationFromSizeParam in src/lib/data.ts.
 */

const SEEN_PREFIX = "epic.flash-sale.promotion_seen";
/** Let the hero paint before the dialog takes over the screen. */
const OPEN_DELAY_MS = 1400;

function dayKey(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

function seenKey(offer: FlashSaleOffer): string {
  return `${SEEN_PREFIX}.${offer.variationId}.${dayKey()}`;
}

function hasSeen(offer: FlashSaleOffer): boolean {
  const key = seenKey(offer);
  try {
    return window.localStorage.getItem(key) === "1";
  } catch {
    try {
      return window.sessionStorage.getItem(key) === "1";
    } catch {
      return false;
    }
  }
}

function remember(offer: FlashSaleOffer): void {
  const key = seenKey(offer);
  try {
    window.localStorage.setItem(key, "1");
  } catch {
    try {
      window.sessionStorage.setItem(key, "1");
    } catch {
      // A storage-disabled browser still closes the dialog for this page.
    }
  }
}

export function FlashSalePromotionModal({
  offer,
  productName,
  locale,
}: {
  offer: FlashSaleOffer;
  /** Localized product name (see localizedProductCopy in src/lib/product-copy.ts). */
  productName: string;
  locale: Locale;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const shownAtRef = useRef<number | null>(null);
  const { t: tt } = useI18n();

  const productHref = `${localizePath(`/coffee/${offer.slug}`, locale)}?${flashSalePackSizeQuery(offer)}`;
  const label = tt("flashSale.popupLabel", "Flash sale offer");
  const { slug, weightLabel, discountPercent } = offer;
  const promotion = useMemo(
    () => flashSalePromotion({ slug, weightLabel, discountPercent }, "home_modal"),
    // The promotion id only depends on these three fields; keying the memo on
    // them keeps the open-once effect from restarting on unrelated re-renders.
    [slug, weightLabel, discountPercent],
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || hasSeen(offer)) return;

    const timer = window.setTimeout(() => {
      if (dialog.open) return;
      remember(offer);
      dialog.showModal();
      setUiOverlayActive("flash-sale-promotion", true);
      closeButtonRef.current?.focus();
      shownAtRef.current = Date.now();
      trackPromotionViewOnce(promotion);
    }, OPEN_DELAY_MS);

    return () => window.clearTimeout(timer);
  }, [offer, promotion]);

  function dismiss(
    method: "button" | "backdrop" | "escape" = "button",
    options?: { select?: boolean },
  ) {
    const openedAt = shownAtRef.current;
    if (openedAt) {
      shownAtRef.current = null;
      // A click-through is measured as select_promotion; counting it as a
      // dismissal would double-report the same interaction.
      if (!options?.select) {
        trackPromotionDismiss(promotion, method, Date.now() - openedAt);
      }
    }
    remember(offer);
    if (dialogRef.current?.open) dialogRef.current.close();
    setUiOverlayActive("flash-sale-promotion", false);
  }

  function selectOffer() {
    trackPromotionSelect(promotion);
    rememberPromotionExposure(promotion);
    dismiss("button", { select: true });
  }

  return (
    <dialog
      ref={dialogRef}
      aria-label={label}
      onCancel={(event) => {
        event.preventDefault();
        dismiss("escape");
      }}
      onClose={() => {
        remember(offer);
        setUiOverlayActive("flash-sale-promotion", false);
      }}
      onClick={(event) => {
        // A click on the backdrop lands on the dialog itself, never on the card.
        if (event.target === dialogRef.current) dismiss("backdrop");
      }}
      className="m-auto w-[calc(100%-3rem)] max-w-[440px] overflow-visible bg-transparent p-0 text-ink backdrop:bg-ink/70 backdrop:backdrop-blur-sm"
    >
      <div className="relative">
        {/* Close sits above the card, so it never covers the artwork. */}
        <button
          ref={closeButtonRef}
          type="button"
          onClick={() => dismiss()}
          aria-label={tt("flashSale.popupClose", "Close offer")}
          className="absolute -top-12 right-0 flex size-10 items-center justify-center !rounded-full rounded-full bg-kraft/95 text-ink shadow-lg transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kraft"
        >
          <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none">
            <path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
          </svg>
        </button>

        <div className="max-h-[calc(100dvh-4rem)] overflow-y-auto rounded-[24px] border border-white/70 bg-kraft shadow-2xl">
          <Image
            src="/assets/promotions/kenya-flash-sale-2026-11.jpg"
            alt={`${productName} · ${offer.salePrice} — ${tt("flashSale.popupEyebrow", "Limited offer")}`}
            width={1200}
            height={1200}
            sizes="(max-width: 480px) 92vw, 440px"
            className="block h-auto w-full"
          />

          <div className="flex items-center gap-3 border-t border-border bg-kraft px-4 py-4">
            <Link
              href={productHref}
              onClick={selectOffer}
              className="inline-flex min-h-11 flex-1 items-center justify-center rounded-full bg-ink px-5 text-[13px] font-semibold tracking-[0.08em] !text-kraft transition-colors hover:bg-orange-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange"
            >
              {tt("flashSale.cta", "Shop now")} →
            </Link>
            <button
              type="button"
              onClick={() => dismiss()}
              className="min-h-11 rounded-full px-4 text-[13px] font-medium text-ink underline decoration-border-strong underline-offset-4 transition-colors hover:text-orange-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange"
            >
              {tt("flashSale.popupDismiss", "Maybe later")}
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
