import { describe, expect, it } from "vitest";
import {
  COFFEE_MONTH_ENDS_AT,
  COFFEE_MONTH_STARTS_AT,
  shouldShowCoffeeMonthPromotion,
} from "@/lib/coffee-month-campaign";

const LAUNCH = COFFEE_MONTH_STARTS_AT;
const CUTOFF = COFFEE_MONTH_ENDS_AT;

describe("coffee month promotion modal eligibility", () => {
  it("shows for a first-time Vietnamese visitor during the campaign", () => {
    expect(shouldShowCoffeeMonthPromotion("vi", false, LAUNCH)).toBe(true);
  });

  it("does not show before launch or outside the Vietnamese storefront", () => {
    expect(shouldShowCoffeeMonthPromotion("vi", false, LAUNCH - 1)).toBe(false);
    expect(shouldShowCoffeeMonthPromotion("en", false, LAUNCH)).toBe(false);
  });

  it("does not show again after dismissal or after the campaign cutoff", () => {
    expect(shouldShowCoffeeMonthPromotion("vi", true, LAUNCH)).toBe(false);
    expect(shouldShowCoffeeMonthPromotion("vi", false, CUTOFF)).toBe(false);
  });
});
