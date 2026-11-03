import { describe, expect, it } from "vitest";
import { getPurchaseSummary, resolveProductType } from "../product-purchase-model";

describe("resolveProductType", () => {
  it("uses WooCommerce type when bulk data has no loaded variations", () => {
    expect(resolveProductType("variable", 0)).toBe("variable");
    expect(resolveProductType("simple", 0)).toBe("simple");
  });

  it("keeps legacy variable data recognizable and leaves unknown data explicit", () => {
    expect(resolveProductType(undefined, 2)).toBe("variable");
    expect(resolveProductType(undefined, 0)).toBe("unknown");
  });
});

describe("getPurchaseSummary", () => {
  it("uses the selected WooCommerce pack and wholesale unit price consistently", () => {
    expect(getPurchaseSummary({
      beanInStock: true,
      hasVariations: true,
      variation: { inStock: true, price: 350_000, weightGrams: 500 },
      baseUnitPrice: 350_000,
      baseWeightGrams: 250,
      simplePackSize: 1,
      quantity: 5,
      wholesaleUnitPrice: 300_000,
    })).toEqual({ canAdd: true, unitPrice: 300_000, weightGrams: 500, total: 1_500_000 });
  });

  it("keeps unavailable packs disabled and clamps displayed quantity totals", () => {
    expect(getPurchaseSummary({
      beanInStock: true,
      hasVariations: true,
      variation: { inStock: false, price: 350_000, weightGrams: 250 },
      baseUnitPrice: 350_000,
      baseWeightGrams: 250,
      simplePackSize: 1,
      quantity: 1,
      wholesaleUnitPrice: null,
    })).toEqual({ canAdd: false, unitPrice: 350_000, weightGrams: 250, total: 350_000 });
  });

  it("derives simple-product pack price and weight from the selected multiplier", () => {
    expect(getPurchaseSummary({
      beanInStock: true,
      hasVariations: false,
      variation: null,
      baseUnitPrice: 120_000,
      baseWeightGrams: 250,
      simplePackSize: 4,
      quantity: 1,
      wholesaleUnitPrice: null,
    })).toEqual({ canAdd: true, unitPrice: 480_000, weightGrams: 1_000, total: 480_000 });
  });

  it("caps the displayed total at the supported 999-unit quantity limit", () => {
    expect(getPurchaseSummary({
      beanInStock: true,
      hasVariations: true,
      variation: { inStock: true, price: 10_000, weightGrams: 250 },
      baseUnitPrice: 10_000,
      baseWeightGrams: 250,
      simplePackSize: 1,
      quantity: 2_000,
      wholesaleUnitPrice: null,
    }).total).toBe(9_990_000);
  });
});
