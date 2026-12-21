import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { STATIC_PATHS } from "@/lib/site-paths";
import {
  PROMOTION_INDEX_PATH,
  RENTAL_PROMOTION_PATH,
  RENTAL_PROMOTION_TERMS,
  formatVnd,
} from "@/lib/promotion-2027";
import { navItems } from "@/lib/data";

const LOCALES = ["vi", "en", "ru", "hi", "zh", "ko", "ja"] as const;

function locale(locale: string): Record<string, any> {
  return JSON.parse(
    readFileSync(new URL(`../../../src/locales/${locale}.json`, import.meta.url), "utf8"),
  );
}

describe("January 2027 automatic-machine promotion", () => {
  it("publishes the dedicated promotion index and detail paths in the shared static site tree", () => {
    expect(PROMOTION_INDEX_PATH).toBe("/promotion");
    expect(RENTAL_PROMOTION_PATH).toBe("/promotion/thue-may-pha-che-tu-dong-2027");
    expect(STATIC_PATHS.some((entry) => entry.path === PROMOTION_INDEX_PATH)).toBe(true);
    expect(STATIC_PATHS.some((entry) => entry.path === RENTAL_PROMOTION_PATH)).toBe(true);
    expect(navItems.some((entry) => entry.href === PROMOTION_INDEX_PATH && entry.key === "promotion")).toBe(true);
  });

  it("shows the illustrative machine banner with localized label and alt on the detail page", () => {
    const pageSource = readFileSync(
      new URL(
        "../../app/[lang]/promotion/thue-may-pha-che-tu-dong-2027/page.tsx",
        import.meta.url,
      ),
      "utf8",
    );
    expect(pageSource).toContain("/assets/promotions/epic-machine-rental-2027-01.webp");
    expect(pageSource).toContain('tt("promotion2027.popup.imageAlt")');
    expect(pageSource).toContain('tt("promotion2027.popup.illustrative")');
    expect(pageSource).toContain('href="#tu-van"');
    const asset = readFileSync(
      new URL("../../../public/assets/promotions/epic-machine-rental-2027-01.webp", import.meta.url),
    );
    expect(asset.length).toBeGreaterThan(10_000);
    for (const code of LOCALES) {
      const popup = locale(code).promotion2027.popup;
      expect(typeof popup.imageAlt).toBe("string");
      expect(popup.imageAlt.length).toBeGreaterThan(12);
      expect(typeof popup.illustrative).toBe("string");
      expect(popup.illustrative.length).toBeGreaterThan(2);
    }
  });

  it("keeps the published commercial terms exact", () => {
    expect(RENTAL_PROMOTION_TERMS).toEqual({
      campaign: "January 2027",
      standardMonthlyRentVnd: 1_800_000,
      epicCoffeeCustomerMonthlyRentVnd: 1_500_000,
      depositVnd: 10_000_000,
      contractMonths: 6,
      newMachinePriceVnd: 26_000_000,
      displayMachinePriceVnd: 18_000_000,
      salesWarrantyMonths: 12,
    });
    expect(formatVnd(1_800_000)).toBe("1.800.000 ₫");
    expect(formatVnd(10_000_000)).toBe("10.000.000 ₫");
  });

  it.each(LOCALES)("has complete promotion copy and metadata in %s", (code) => {
    const dict = locale(code);
    const promo = dict.promotion2027;
    expect(promo).toBeTruthy();
    for (const group of ["hero", "rental", "purchase", "contact", "wholesaleTeaser"]) {
      expect(promo[group]).toBeTruthy();
    }
    expect(typeof dict.meta?.promotion2027?.title).toBe("string");
    expect(dict.meta.promotion2027.title.length).toBeGreaterThan(8);
    expect(typeof dict.meta.promotion2027.description).toBe("string");
    expect(dict.meta.promotion2027.description.length).toBeGreaterThan(40);
    for (const key of [
      "hero.title",
      "hero.body",
      "rental.title",
      "rental.standardBody",
      "rental.epicBody",
      "rental.terms",
      "purchase.newTitle",
      "purchase.displayTitle",
      "purchase.warrantyTitle",
      "contact.submit",
    ]) {
      const value = key.split(".").reduce((node, part) => node?.[part], promo);
      expect(typeof value, key).toBe("string");
      expect(value.length, key).toBeGreaterThanOrEqual(2);
    }
    expect(promo.rental.terms).toContain("{deposit}");
    expect(promo.rental.terms).toContain("{months}");
    expect(dict.meta.promotion2027.description).toContain("1.800.000");
    expect(dict.meta.promotion2027.description).toContain("1.500.000");
    expect(dict.meta.promotion2027.description).toContain("10.000.000");
    expect(dict.meta.promotion2027.description).toContain("26.000.000");
    expect(dict.meta.promotion2027.description).toContain("18.000.000");
    expect(typeof dict.nav?.promotion).toBe("string");
    expect(dict.nav.promotion.length).toBeGreaterThan(1);
    expect(typeof dict.meta?.promotionIndex?.title).toBe("string");
    expect(dict.meta.promotionIndex.title.length).toBeGreaterThan(8);
    expect(typeof dict.meta.promotionIndex.description).toBe("string");
    expect(dict.meta.promotionIndex.description.length).toBeGreaterThan(40);
    expect(typeof dict.promotionIndex?.title).toBe("string");
    expect(typeof dict.promotionIndex?.body).toBe("string");
    expect(typeof dict.promotionIndex?.detailCta).toBe("string");
  });

  it.each(LOCALES)("never exposes internal commission or unconfirmed promises in %s", (code) => {
    const copy = JSON.stringify({
      meta: locale(code).meta.promotion2027,
      promo: locale(code).promotion2027,
    }).toLowerCase();
    for (const forbidden of [
      "hoa hồng",
      "hoa hong",
      "commission",
      "10%",
      "miễn phí lắp đặt",
      "free installation",
      "cam kết cà phê",
      "coffee commitment",
      "tối thiểu",
      "minimum",
    ]) {
      expect(copy).not.toContain(forbidden);
    }
  });
});
