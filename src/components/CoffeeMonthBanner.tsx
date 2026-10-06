"use client";

import { isCoffeeMonthCampaignActive } from "@/lib/coffee-month-campaign";
import { useCoffeeMonthRefresh } from "@/hooks/useCoffeeMonthRefresh";

export function CoffeeMonthBanner() {
  useCoffeeMonthRefresh();
  if (!isCoffeeMonthCampaignActive()) return null;

  return (
    <div
      role="status"
      className="mb-6 rounded-xl border border-orange/30 bg-[#f4e8db] px-4 py-3 text-[13px] leading-relaxed text-ink"
    >
      <span className="font-mono font-semibold tracking-[0.06em] text-orange-dark">
        THÁNG CÀ PHÊ
      </span>
      <span className="mx-2 text-orange-dark" aria-hidden="true">·</span>
      Freeship mọi đơn toàn quốc, không cần mã — đến hết 31/10.
    </div>
  );
}
