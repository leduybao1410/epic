"use client";

import { isCoffeeMonthCampaignActive } from "@/lib/coffee-month-campaign";
import { useCoffeeMonthRefresh } from "@/hooks/useCoffeeMonthRefresh";
import { coffeeMonthPromotion, type PromotionSlot } from "@/lib/promotion";
import { PromotionSurface } from "@/components/PromotionTracking";
import { useI18n } from "@/i18n/use-locale";

/** Inline campaign banner. The slot is passed in so the same copy on the
 *  catalog, a product page and checkout is reported separately. */
export function CoffeeMonthBanner({ slot = "catalog_banner" }: { slot?: PromotionSlot }) {
  const { t } = useI18n();
  useCoffeeMonthRefresh();
  if (!isCoffeeMonthCampaignActive()) return null;

  return (
    <PromotionSurface
      promotion={coffeeMonthPromotion(slot)}
      role="status"
      className="mb-6 rounded-xl border border-orange/30 bg-[#f4e8db] px-4 py-3 text-[13px] leading-relaxed text-ink"
    >
      <span className="font-mono font-semibold tracking-[0.06em] text-orange-dark">
        {t("coffeeMonth.bannerLabel")}
      </span>
      <span className="mx-2 text-orange-dark" aria-hidden="true">·</span>
      {t("coffeeMonth.bannerText")}
    </PromotionSurface>
  );
}
