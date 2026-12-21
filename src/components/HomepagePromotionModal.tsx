"use client";

import { useEffect, useState } from "react";
import type { Locale } from "@/i18n/types";
import type { FlashSaleOffer } from "@/lib/flash-sale";
import {
  hasSeenMachineRentalPromotion,
  shouldShowMachineRentalPromotion,
} from "@/lib/homepage-promotion";
import { FlashSalePromotionModal } from "@/components/FlashSalePromotionModal";
import { MachineRentalPromotionModal } from "@/components/MachineRentalPromotionModal";

type HomepageCreative = "machine-rental-2027" | "flash-sale" | null;

/**
 * Single homepage promotion popup selector.
 *
 * The January 2027 machine-rental announcement is a separate creative with its
 * own lifecycle and once-per-day seen key. When it is active and unseen it
 * gets the homepage popup slot; the existing live flash-sale creative remains
 * intact and falls back into the same slot afterwards (or after the rental
 * campaign ends), preserving its own content, CTA and cadence.
 */
export function HomepagePromotionModal({
  offer,
  productName,
  locale,
}: {
  offer: FlashSaleOffer | null;
  productName: string;
  locale: Locale;
}) {
  const [creative, setCreative] = useState<HomepageCreative>(null);

  useEffect(() => {
    // Defer the client-only storage/lifecycle choice until after hydration.
    const timer = window.setTimeout(() => {
      if (shouldShowMachineRentalPromotion(hasSeenMachineRentalPromotion())) {
        setCreative("machine-rental-2027");
      } else if (offer) {
        setCreative("flash-sale");
      } else {
        setCreative(null);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [offer]);

  if (creative === "machine-rental-2027") {
    return <MachineRentalPromotionModal locale={locale} />;
  }
  if (creative === "flash-sale" && offer) {
    return <FlashSalePromotionModal offer={offer} productName={productName} locale={locale} />;
  }
  return null;
}
