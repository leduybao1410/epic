import { describe, expect, it } from "vitest";
import { parseWholesaleWeight, wholesaleLineTotal, wholesaleTotals } from "../wholesale-weight";

describe("wholesale weights and totals", () => {
  it.each(["1,5", "1.5"])("reads %s kg and applies VAT", (input) => {
    const grams = parseWholesaleWeight(input);
    expect(grams).toBe(1500);
    expect(wholesaleTotals(wholesaleLineTotal(400_000, grams!))).toEqual({
      subtotal: 600_000,
      vat: 48_000,
      total: 648_000,
    });
  });

  it.each(["0", "-1", "0,05", "999.1", "1000", "1e2", ""])("rejects %j", (input) => {
    expect(parseWholesaleWeight(input)).toBeNull();
  });

  it("rounds the line subtotal to whole VND", () => {
    expect(wholesaleLineTotal(400_005, 100)).toBe(40_001);
  });
});
