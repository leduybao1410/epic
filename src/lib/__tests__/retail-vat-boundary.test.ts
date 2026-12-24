import { describe, expect, it } from "vitest";
import {
  RETAIL_VAT_CUTOFF_AT,
  LEGACY_RETAIL_VAT_RATE,
  calculateRetailVat,
  isRetailVatRateExpired,
  normalizeRetailVatRate,
  parseVatFeeName,
  pendingOrderVatRate,
  resolveRetailVat,
  resolveRetailVatRate,
  vatFeeName,
} from "@/lib/retail-vat";

describe("retail VAT policy cutoff", () => {
  it("selects 8% before 2027-01-01T00:00:00+07:00 and 10% exactly at the cutoff", () => {
    expect(RETAIL_VAT_CUTOFF_AT).toBe(Date.parse("2027-01-01T00:00:00+07:00"));
    expect(resolveRetailVatRate(RETAIL_VAT_CUTOFF_AT - 1)).toBe(8);
    expect(resolveRetailVatRate(RETAIL_VAT_CUTOFF_AT)).toBe(10);
    expect(resolveRetailVatRate(RETAIL_VAT_CUTOFF_AT + 1)).toBe(10);
    expect(resolveRetailVatRate(new Date("2026-12-31T16:59:59.999Z"))).toBe(8);
    expect(resolveRetailVatRate(new Date("2026-12-31T17:00:00.000Z"))).toBe(10);
  });

  it("calculates VAT on discounted goods only, with whole-VND rounding, and never on shipping", () => {
    expect(resolveRetailVat(500_000, 50_000, 30_000, RETAIL_VAT_CUTOFF_AT - 1)).toEqual({
      vatRate: 8,
      vatBase: 450_000,
      vatAmount: 36_000,
      total: 516_000,
    });
    expect(resolveRetailVat(500_000, 50_000, 30_000, RETAIL_VAT_CUTOFF_AT)).toEqual({
      vatRate: 10,
      vatBase: 450_000,
      vatAmount: 45_000,
      total: 525_000,
    });
    expect(calculateRetailVat(101, 0, 0, RETAIL_VAT_CUTOFF_AT - 1).vatAmount).toBe(8);
    expect(calculateRetailVat(101, 0, 0, RETAIL_VAT_CUTOFF_AT).vatAmount).toBe(10);
    expect(calculateRetailVat(105, 0, 0, RETAIL_VAT_CUTOFF_AT).vatAmount).toBe(11);
    expect(calculateRetailVat(100, 200, 10, RETAIL_VAT_CUTOFF_AT)).toEqual({
      vatBase: 0,
      vatAmount: 0,
      total: 10,
    });
  });

  it("reads legacy 8% and new 10% fee names/metadata, defaulting missing legacy records to 8%", () => {
    expect(parseVatFeeName("VAT (8%)")).toBe(8);
    expect(parseVatFeeName("VAT (10%)")).toBe(10);
    expect(parseVatFeeName("VAT (10.0%)")).toBe(10);
    expect(parseVatFeeName("Shipping")).toBeNull();
    expect(vatFeeName(8)).toBe("VAT (8%)");
    expect(vatFeeName(10)).toBe("VAT (10%)");
    expect(normalizeRetailVatRate("10")).toBe(10);
    expect(normalizeRetailVatRate(undefined)).toBe(LEGACY_RETAIL_VAT_RATE);
    expect(pendingOrderVatRate({ vatBase: 100, vatAmount: 8 })).toBe(8);
    expect(pendingOrderVatRate({ vatRate: 10, vatBase: 100, vatAmount: 10 })).toBe(10);
    expect(pendingOrderVatRate({})).toBeNull();
    expect(isRetailVatRateExpired(8, RETAIL_VAT_CUTOFF_AT - 1)).toBe(false);
    expect(isRetailVatRateExpired(8, RETAIL_VAT_CUTOFF_AT)).toBe(true);
    expect(isRetailVatRateExpired(10, RETAIL_VAT_CUTOFF_AT)).toBe(false);
  });
});
