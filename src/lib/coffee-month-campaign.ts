/** Vietnam-local campaign window: available from October 6 at 13:35 through October 31. */
export const COFFEE_MONTH_STARTS_AT = Date.parse("2026-10-06T13:35:00+07:00");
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

/**
 * Longest delay `setTimeout` can take: the delay is a signed 32-bit `long`,
 * so any value above 2,147,483,647 ms wraps to a negative number, which the
 * timer algorithm clamps to 0 — firing immediately. In the first days of the
 * campaign the gap to COFFEE_MONTH_ENDS_AT is ~25.4 days (> 24.855 days), so
 * an uncapped delay makes `useCoffeeMonthRefresh` schedule a 0ms timer that
 * bumps `revision` on every tick: an infinite render loop that re-fires every
 * consumer (the checkout fee quote and coupon quote) thousands of times a
 * second. Always clamp to this.
 */
export const MAX_TIMEOUT_MS = 2_147_483_647;

/**
 * Milliseconds until the next campaign boundary to refresh at, safe for
 * `setTimeout`. `null` once the campaign has ended (no further boundary).
 * Callers should re-evaluate after it fires; a capped delay simply re-checks
 * on the next tick toward the real boundary.
 */
export function nextCoffeeMonthRefreshDelay(now = Date.now()): number | null {
  const nextBoundary = now < COFFEE_MONTH_STARTS_AT
    ? COFFEE_MONTH_STARTS_AT
    : now < COFFEE_MONTH_ENDS_AT
      ? COFFEE_MONTH_ENDS_AT
      : null;
  if (nextBoundary === null) return null;
  return Math.min(MAX_TIMEOUT_MS, Math.max(0, nextBoundary - now + 25));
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
