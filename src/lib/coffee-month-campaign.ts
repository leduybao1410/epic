/** Vietnam-local campaign window: launch evening on October 6 through October 31. */
export const COFFEE_MONTH_STARTS_AT = Date.parse("2026-10-06T20:00:00+07:00");
export const COFFEE_MONTH_ENDS_AT = Date.parse("2026-11-01T00:00:00+07:00");
export const COFFEE_MONTH_COUPON_CODE = "FREESHIP";

export function isCoffeeMonthCampaignActive(now = Date.now()): boolean {
  return now >= COFFEE_MONTH_STARTS_AT && now < COFFEE_MONTH_ENDS_AT;
}

export function shouldShowCoffeeMonthPromotion(
  locale: string,
  hasSeenPromotion: boolean,
  now = Date.now(),
): boolean {
  return locale === "vi" && !hasSeenPromotion && isCoffeeMonthCampaignActive(now);
}

export function getCoffeeMonthCouponCode(now = Date.now()): string | null {
  return isCoffeeMonthCampaignActive(now) ? COFFEE_MONTH_COUPON_CODE : null;
}

export function isCoffeeMonthCouponAvailable(code: string, now = Date.now()): boolean {
  return code.trim().toUpperCase() !== COFFEE_MONTH_COUPON_CODE || isCoffeeMonthCampaignActive(now);
}

/** SePay transaction_date is Vietnam-local in its documented gateway examples. */
export function parseSepayTransactionTime(value: string): number | null {
  const input = value.trim();
  const vietnamLocal = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}$/.test(input)
    ? `${input.replace(" ", "T")}+07:00`
    : input;
  const timestamp = Date.parse(vietnamLocal);
  return Number.isFinite(timestamp) ? timestamp : null;
}
