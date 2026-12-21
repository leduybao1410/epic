import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  MACHINE_RENTAL_POPUP_ENDS_AT,
  MACHINE_RENTAL_POPUP_STARTS_AT,
  MACHINE_RENTAL_PROMOTION_CREATIVE,
  MACHINE_RENTAL_PROMOTION_ID,
  isMachineRentalPromotionActive,
  machineRentalPromotion,
  shouldShowMachineRentalPromotion,
} from "@/lib/homepage-promotion";
import { RENTAL_PROMOTION_TERMS, formatVnd } from "@/lib/promotion-2027";

const LOCALES = ["vi", "en", "ru", "hi", "zh", "ko", "ja"] as const;

type LocaleDict = { promotion2027: { popup: Record<string, string> } };

function locale(code: string): LocaleDict {
  return JSON.parse(
    readFileSync(new URL(`../../../src/locales/${code}.json`, import.meta.url), "utf8"),
  ) as LocaleDict;
}

describe("January 2027 machine rental homepage popup creative", () => {
  it("keeps a separate creative identity for the rental campaign", () => {
    expect(MACHINE_RENTAL_PROMOTION_ID).toBe("machine_rental_2027_01");
    expect(MACHINE_RENTAL_PROMOTION_CREATIVE).toBe("machine-rental-2027-01");
    expect(machineRentalPromotion("home_modal")).toEqual({
      id: MACHINE_RENTAL_PROMOTION_ID,
      name: "EPIC automatic machine rental — January 2027",
      creative: MACHINE_RENTAL_PROMOTION_CREATIVE,
      slot: "home_modal",
    });
  });

  it("announces now and runs through the end of January 2027 in Vietnam", () => {
    expect(MACHINE_RENTAL_POPUP_STARTS_AT).toBe(Date.parse("2026-12-21T00:00:00+07:00"));
    expect(MACHINE_RENTAL_POPUP_ENDS_AT).toBe(Date.parse("2027-02-01T00:00:00+07:00"));
    const now = Date.parse("2026-12-21T12:00:00+07:00");
    expect(isMachineRentalPromotionActive(now)).toBe(true);
    expect(isMachineRentalPromotionActive(Date.parse("2027-01-31T23:59:59+07:00"))).toBe(true);
    expect(isMachineRentalPromotionActive(MACHINE_RENTAL_POPUP_STARTS_AT - 1)).toBe(false);
    expect(isMachineRentalPromotionActive(MACHINE_RENTAL_POPUP_ENDS_AT)).toBe(false);
    expect(shouldShowMachineRentalPromotion(false, now)).toBe(true);
    expect(shouldShowMachineRentalPromotion(true, now)).toBe(false);
  });

  it.each(LOCALES)("has localized banner popup copy with exact live pricing, deposit and contract copy in %s", (code) => {
    const dict = locale(code);
    const popup = dict.promotion2027.popup;
    for (const key of ["label", "eyebrow", "title", "priceNote", "terms", "cta", "imageAlt", "illustrative"]) {
      expect(typeof popup[key], key).toBe("string");
      expect(popup[key].length, key).toBeGreaterThanOrEqual(2);
    }
    expect(popup.terms).toContain("{deposit}");
    expect(popup.terms).toContain("{months}");
    expect(formatVnd(RENTAL_PROMOTION_TERMS.epicCoffeeCustomerMonthlyRentVnd)).toBe("1.500.000 ₫");
    expect(formatVnd(RENTAL_PROMOTION_TERMS.depositVnd)).toBe("10.000.000 ₫");
    expect(RENTAL_PROMOTION_TERMS.contractMonths).toBe(6);
    expect(formatVnd(RENTAL_PROMOTION_TERMS.epicCoffeeCustomerMonthlyRentVnd).includes("1.500.000")).toBe(true);
    const copy = JSON.stringify(popup).toLowerCase();
    expect(copy).not.toContain("sku");
    expect(copy).not.toContain("model");
  });
});
