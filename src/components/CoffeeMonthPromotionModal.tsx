"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef } from "react";
import { useCoffeeMonthRefresh } from "@/hooks/useCoffeeMonthRefresh";
import { shouldShowCoffeeMonthPromotion } from "@/lib/coffee-month-campaign";
import { coffeeMonthPromotion, rememberPromotionExposure } from "@/lib/promotion";
import { trackPromotionDismiss, trackPromotionSelect } from "@/lib/analytics";
import { trackPromotionViewOnce } from "@/components/PromotionTracking";
import { setUiOverlayActive } from "@/lib/ui-overlays";
import { useI18n } from "@/i18n/use-locale";
import { useLocalizedPath } from "@/hooks/useLocalizedPath";

const SEEN_KEY = "epic.coffee_month_2026.promotion_seen";

function hasSeenPromotion(): boolean {
  try {
    return window.localStorage.getItem(SEEN_KEY) === "1";
  } catch {
    try {
      return window.sessionStorage.getItem(SEEN_KEY) === "1";
    } catch {
      return false;
    }
  }
}

function rememberPromotion(): void {
  try {
    window.localStorage.setItem(SEEN_KEY, "1");
  } catch {
    try {
      window.sessionStorage.setItem(SEEN_KEY, "1");
    } catch {
      // A storage-disabled browser can still dismiss the modal for this page.
    }
  }
}

export function CoffeeMonthPromotionModal({ locale }: { locale: string }) {
  const { t } = useI18n();
  const localizedPath = useLocalizedPath();
  const campaignRevision = useCoffeeMonthRefresh();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const shownAtRef = useRef<number | null>(null);
  const promotion = useMemo(() => coffeeMonthPromotion("site_modal"), []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (shouldShowCoffeeMonthPromotion(locale, hasSeenPromotion())) {
      rememberPromotion();
      if (!dialog.open) {
        dialog.showModal();
        setUiOverlayActive("coffee-month-promotion", true);
        closeButtonRef.current?.focus();
        shownAtRef.current = Date.now();
        trackPromotionViewOnce(promotion);
      }
    } else if (dialog.open) {
      dialog.close();
      setUiOverlayActive("coffee-month-promotion", false);
    }
  }, [campaignRevision, locale, promotion]);

  function finish(method: "button" | "escape" | "auto") {
    const openedAt = shownAtRef.current;
    if (openedAt) {
      shownAtRef.current = null;
      trackPromotionDismiss(promotion, method, Date.now() - openedAt);
    }
    rememberPromotion();
    if (dialogRef.current?.open) dialogRef.current.close();
    setUiOverlayActive("coffee-month-promotion", false);
  }

  function dismiss() {
    finish("button");
  }

  function selectCoffee() {
    trackPromotionSelect(promotion);
    rememberPromotionExposure(promotion);
    shownAtRef.current = null;
    rememberPromotion();
    if (dialogRef.current?.open) dialogRef.current.close();
    setUiOverlayActive("coffee-month-promotion", false);
  }

  function handleClose() {
    // onClose also fires for programmatic closes (campaign ended mid-session):
    // those are reported as "auto" so the dismissal rate stays honest.
    if (shownAtRef.current) {
      const openedAt = shownAtRef.current;
      shownAtRef.current = null;
      trackPromotionDismiss(promotion, "auto", Date.now() - openedAt);
    }
    rememberPromotion();
    setUiOverlayActive("coffee-month-promotion", false);
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="coffee-month-promotion-title"
      aria-describedby="coffee-month-promotion-description"
      onCancel={(event) => {
        event.preventDefault();
        finish("escape");
      }}
      onClose={handleClose}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[560px] overflow-y-auto rounded-[26px] border border-white/80 bg-kraft p-0 text-ink shadow-2xl backdrop:bg-ink/70 backdrop:backdrop-blur-sm"
    >
      <div className="relative overflow-hidden p-5 sm:p-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-16 -right-14 size-44 rounded-full bg-orange/10"
        />
        <div className="relative flex items-center justify-between gap-4">
          <div>
            <div className="font-display text-[25px] leading-none tracking-[0.08em]">EPIC</div>
            <div className="mt-1 font-mono text-[9px] tracking-[0.3em]">COFFEE ROASTER</div>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={dismiss}
            aria-label={t("coffeeMonth.modalCloseAria")}
            className="flex size-11 shrink-0 items-center justify-center rounded-full border border-border text-ink transition-colors hover:bg-alt focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange"
          >
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none">
              <path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <div className="relative mt-6 rounded-[20px] border border-white/80 bg-orange px-5 py-6 text-white shadow-[0_7px_0_rgba(26,21,18,0.12)] sm:px-7 sm:py-7">
          <div className="font-mono text-[11px] font-semibold tracking-[0.18em] text-white/85">
            {t("coffeeMonth.modalEyebrow")}
          </div>
          <h2
            id="coffee-month-promotion-title"
            className="mt-2 font-sans text-[clamp(2.7rem,12vw,4.4rem)] font-black leading-[0.92] tracking-[-0.065em]"
          >
            {t("coffeeMonth.modalTitle")}
          </h2>
          <p className="mt-3 font-display text-[27px] leading-tight sm:text-[32px]">{t("coffeeMonth.modalSubtitle")}</p>
          <div className="mt-5 flex flex-wrap gap-2 font-mono text-[10px] font-semibold tracking-[0.07em] sm:text-[11px]">
            <span className="rounded-full border border-white/65 px-3 py-2">{t("coffeeMonth.badgeAutoApply")}</span>
            <span className="rounded-full border border-white/65 px-3 py-2">{t("coffeeMonth.badgeNoCode")}</span>
            <span className="rounded-full border border-white/65 px-3 py-2">{t("coffeeMonth.badgeDeadline")}</span>
          </div>
        </div>

        <p
          id="coffee-month-promotion-description"
          className="relative mt-5 text-[14px] leading-[1.65] text-body-muted sm:text-[15px]"
        >
          {t("coffeeMonth.modalDescription")}
        </p>

        <div className="relative mt-6 grid gap-3 sm:grid-cols-[1fr_auto]">
          <Link
            href={localizedPath("/coffee")}
            onClick={selectCoffee}
            className="inline-flex min-h-12 items-center justify-center rounded-full bg-ink px-6 text-center text-[13px] font-semibold tracking-[0.08em] !text-kraft transition-colors hover:bg-orange-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange"
          >
            {t("coffeeMonth.modalCta")}
          </Link>
          <button
            type="button"
            onClick={dismiss}
            className="min-h-12 rounded-full px-5 text-[13px] font-medium text-ink underline decoration-border-strong underline-offset-4 transition-colors hover:text-orange-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange"
          >
            {t("coffeeMonth.modalDismiss")}
          </button>
        </div>
      </div>
    </dialog>
  );
}
