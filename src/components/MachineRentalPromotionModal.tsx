"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useRef } from "react";
import { localizePath } from "@/i18n/paths";
import { useI18n } from "@/i18n/use-locale";
import type { Locale } from "@/i18n/types";
import {
  MACHINE_RENTAL_POPUP_OPEN_DELAY_MS,
  hasSeenMachineRentalPromotion,
  machineRentalPromotion,
  rememberMachineRentalPromotion,
  shouldShowMachineRentalPromotion,
} from "@/lib/homepage-promotion";
import { RENTAL_PROMOTION_PATH, RENTAL_PROMOTION_TERMS, formatVnd } from "@/lib/promotion-2027";
import { rememberPromotionExposure } from "@/lib/promotion";
import { trackPromotionDismiss, trackPromotionSelect } from "@/lib/analytics";
import { trackPromotionViewOnce } from "@/components/PromotionTracking";
import { setUiOverlayActive } from "@/lib/ui-overlays";

/**
 * January 2027 automatic-machine rental creative for the homepage popup.
 *
 * Reuses the existing homepage advertising popup behaviour and visual shell:
 * delayed open, native accessible dialog, once-per-visitor-per-day dismissal,
 * explicit close/escape/backdrop and promotion analytics. The banner image is
 * text-free EPIC campaign artwork; all pricing, terms and CTA copy come from
 * the localized live HTML and the shared `RENTAL_PROMOTION_TERMS` constants so
 * they cannot drift from the promotion page.
 */
export function MachineRentalPromotionModal({ locale }: { locale: Locale }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const shownAtRef = useRef<number | null>(null);
  const { t: tt } = useI18n();
  const promotion = useMemo(() => machineRentalPromotion("home_modal"), []);

  const rentalHref = localizePath(RENTAL_PROMOTION_PATH, locale);
  const price = `${formatVnd(RENTAL_PROMOTION_TERMS.epicCoffeeCustomerMonthlyRentVnd)}${tt("promotion2027.perMonth")}`;
  const terms = tt("promotion2027.popup.terms")
    .replace("{deposit}", formatVnd(RENTAL_PROMOTION_TERMS.depositVnd))
    .replace("{months}", String(RENTAL_PROMOTION_TERMS.contractMonths));

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!shouldShowMachineRentalPromotion(hasSeenMachineRentalPromotion())) return;

    const timer = window.setTimeout(() => {
      if (dialog.open || !shouldShowMachineRentalPromotion(hasSeenMachineRentalPromotion())) return;
      rememberMachineRentalPromotion();
      dialog.showModal();
      setUiOverlayActive("machine-rental-promotion", true);
      closeButtonRef.current?.focus();
      shownAtRef.current = Date.now();
      trackPromotionViewOnce(promotion);
    }, MACHINE_RENTAL_POPUP_OPEN_DELAY_MS);

    return () => window.clearTimeout(timer);
  }, [promotion]);

  function dismiss(
    method: "button" | "backdrop" | "escape" = "button",
    options?: { select?: boolean },
  ) {
    const openedAt = shownAtRef.current;
    if (openedAt) {
      shownAtRef.current = null;
      if (!options?.select) {
        trackPromotionDismiss(promotion, method, Date.now() - openedAt);
      }
    }
    rememberMachineRentalPromotion();
    if (dialogRef.current?.open) dialogRef.current.close();
    setUiOverlayActive("machine-rental-promotion", false);
  }

  function selectOffer() {
    trackPromotionSelect(promotion);
    rememberPromotionExposure(promotion);
    dismiss("button", { select: true });
  }

  return (
    <dialog
      ref={dialogRef}
      aria-label={tt("promotion2027.popup.label")}
      onCancel={(event) => {
        event.preventDefault();
        dismiss("escape");
      }}
      onClose={() => {
        rememberMachineRentalPromotion();
        setUiOverlayActive("machine-rental-promotion", false);
      }}
      onClick={(event) => {
        // A click on the backdrop lands on the dialog itself, never on the card.
        if (event.target === dialogRef.current) dismiss("backdrop");
      }}
      className="m-auto w-[calc(100%-3rem)] max-w-[440px] overflow-visible bg-transparent p-0 text-ink backdrop:bg-ink/70 backdrop:backdrop-blur-sm"
    >
      <div className="relative">
        <button
          ref={closeButtonRef}
          type="button"
          onClick={() => dismiss()}
          aria-label={tt("flashSale.popupClose", "Close offer")}
          className="absolute -top-12 right-0 flex size-10 items-center justify-center rounded-full bg-kraft/95 text-ink shadow-lg transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kraft"
        >
          <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none">
            <path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
          </svg>
        </button>

        <div className="max-h-[calc(100dvh-4rem)] overflow-y-auto rounded-[24px] border border-white/70 bg-kraft shadow-2xl">
          <div className="relative">
            <Image
              src="/assets/promotions/epic-machine-rental-2027-01.webp"
              alt={tt("promotion2027.popup.imageAlt")}
              width={1200}
              height={1200}
              sizes="(max-width: 480px) 92vw, 440px"
              className="block h-auto w-full"
            />
            <span className="absolute left-3 top-3 rounded-full bg-ink/85 px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-kraft backdrop-blur-sm">
              {tt("promotion2027.popup.illustrative")}
            </span>
          </div>

          <div className="border-t border-border bg-kraft px-5 py-4">
            <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-orange-dark">
              {tt("promotion2027.popup.eyebrow")}
            </div>
            <h2 className="mt-1.5 font-display text-[24px] leading-[1.08] font-normal text-ink sm:text-[26px]">
              {tt("promotion2027.popup.title")}
            </h2>
            <div className="mt-2 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
              <span className="font-display text-[30px] leading-none font-semibold text-ink sm:text-[34px]">{price}</span>
            </div>
            <p className="mt-1 text-[13px] font-medium leading-snug text-orange-dark">
              {tt("promotion2027.popup.priceNote")}
            </p>
            <p className="mt-2 text-[13px] leading-[1.55] text-body">{terms}</p>
          </div>

          <div className="flex items-center gap-3 border-t border-border bg-kraft px-4 py-4">
            <Link
              href={rentalHref}
              onClick={selectOffer}
              className="inline-flex min-h-11 flex-1 items-center justify-center rounded-full bg-ink px-4 text-center text-[12px] font-semibold tracking-[0.04em] !text-kraft transition-colors hover:bg-orange-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange sm:px-5 sm:text-[13px] sm:tracking-[0.08em]"
            >
              {tt("promotion2027.popup.cta")} →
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
