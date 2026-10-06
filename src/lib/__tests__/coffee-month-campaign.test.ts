import { describe, expect, it } from "vitest";
import {
  COFFEE_MONTH_ENDS_AT,
  COFFEE_MONTH_STARTS_AT,
  getCoffeeMonthCouponCode,
  isCoffeeMonthCouponAvailable,
  isCoffeeMonthCampaignActive,
  parseSepayTransactionTime,
} from "@/lib/coffee-month-campaign";

describe("coffee month free shipping window", () => {
  it("applies to every order from the launch time through October 31 in Vietnam", () => {
    expect(COFFEE_MONTH_STARTS_AT).toBe(Date.parse("2026-10-06T20:00:00+07:00"));
    expect(COFFEE_MONTH_ENDS_AT).toBe(Date.parse("2026-11-01T00:00:00+07:00"));
    expect(getCoffeeMonthCouponCode(COFFEE_MONTH_STARTS_AT)).toBe("FREESHIP");
    expect(getCoffeeMonthCouponCode(COFFEE_MONTH_ENDS_AT - 1)).toBe("FREESHIP");
    expect(isCoffeeMonthCouponAvailable("freeship", COFFEE_MONTH_STARTS_AT)).toBe(true);
  });

  it("keeps the campaign coupon unavailable before launch and at the end boundary", () => {
    expect(getCoffeeMonthCouponCode(COFFEE_MONTH_STARTS_AT - 1)).toBeNull();
    expect(getCoffeeMonthCouponCode(COFFEE_MONTH_ENDS_AT)).toBeNull();
    expect(isCoffeeMonthCouponAvailable("FREESHIP", COFFEE_MONTH_STARTS_AT - 1)).toBe(false);
    expect(isCoffeeMonthCouponAvailable("FREESHIP", COFFEE_MONTH_ENDS_AT)).toBe(false);
  });

  it("uses a supplied clock so callers can test campaign boundaries deterministically", () => {
    expect(isCoffeeMonthCampaignActive(COFFEE_MONTH_STARTS_AT)).toBe(true);
    expect(isCoffeeMonthCampaignActive(COFFEE_MONTH_ENDS_AT)).toBe(false);
  });

  it("parses SePay transaction times as Vietnam local time when no offset is supplied", () => {
    expect(parseSepayTransactionTime("2026-10-31 23:59:59")).toBe(COFFEE_MONTH_ENDS_AT - 1000);
    expect(parseSepayTransactionTime("2026-11-01 00:00:00")).toBe(COFFEE_MONTH_ENDS_AT);
    expect(parseSepayTransactionTime("not-a-date")).toBeNull();
  });
});
