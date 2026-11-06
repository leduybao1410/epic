import { describe, expect, it } from "vitest";
import { defaultPackVariation } from "@/lib/data";
import type { PackVariation } from "@/lib/data";
import { FLASH_SALE_SLUG, resolveFlashSaleOffer } from "@/lib/flash-sale";

function pack(overrides: Partial<PackVariation> & Pick<PackVariation, "variationId" | "weightGrams">): PackVariation {
  const { variationId, weightGrams, ...rest } = overrides;
  return {
    variationId,
    weightGrams,
    weightLabel: `${weightGrams}g`,
    price: "350.000₫",
    inStock: true,
    sku: "",
    ...rest,
  };
}

const sampleOnSale = pack({
  variationId: 900,
  weightGrams: 12,
  weightLabel: "12g",
  price: "15.000₫",
  regularPrice: "50.000₫",
  regularPriceVnd: 50000,
  stockLeft: 7,
});

describe("resolveFlashSaleOffer", () => {
  it("describes the promoted sample pack while it is on sale and in stock", () => {
    const offer = resolveFlashSaleOffer({ slug: FLASH_SALE_SLUG, variations: [sampleOnSale] });
    expect(offer).not.toBeNull();
    expect(offer).toMatchObject({
      slug: FLASH_SALE_SLUG,
      variationId: 900,
      weightLabel: "12g",
      salePrice: "15.000₫",
      salePriceVnd: 15000,
      regularPrice: "50.000₫",
      regularPriceVnd: 50000,
      discountPercent: 70,
      stockLeft: 7,
    });
  });

  it("disappears once the promoted packs are sold out", () => {
    const soldOut = { ...sampleOnSale, inStock: false, stockLeft: 0 };
    expect(resolveFlashSaleOffer({ slug: FLASH_SALE_SLUG, variations: [soldOut] })).toBeNull();
  });

  it("disappears when the sale price is cleared (back to the regular price)", () => {
    const backToRegular = {
      ...sampleOnSale,
      price: "50.000₫",
      regularPrice: undefined,
      regularPriceVnd: undefined,
    };
    expect(resolveFlashSaleOffer({ slug: FLASH_SALE_SLUG, variations: [backToRegular] })).toBeNull();
  });

  it("ignores other products and other pack sizes", () => {
    expect(resolveFlashSaleOffer({ slug: "ethiopia", variations: [sampleOnSale] })).toBeNull();
    const onlyBags = [pack({ variationId: 3, weightGrams: 250 })];
    expect(resolveFlashSaleOffer({ slug: FLASH_SALE_SLUG, variations: onlyBags })).toBeNull();
  });

  it("tolerates a missing product or catalog failure", () => {
    expect(resolveFlashSaleOffer(null)).toBeNull();
    expect(resolveFlashSaleOffer(undefined)).toBeNull();
  });
});

describe("defaultPackVariation", () => {
  const sample = pack({ variationId: 1, weightGrams: 12, inStock: true });
  const bag250 = pack({ variationId: 2, weightGrams: 250, inStock: true });
  const bag500 = pack({ variationId: 3, weightGrams: 500, inStock: true });

  it("opens on a normal bag, not the lighter sample pack", () => {
    expect(defaultPackVariation([sample, bag500, bag250])?.variationId).toBe(2);
  });

  it("falls back to in-stock packs when every normal bag is out of stock", () => {
    const soldBags = [{ ...bag250, inStock: false }, { ...bag500, inStock: false }];
    expect(defaultPackVariation([sample, ...soldBags])?.variationId).toBe(1);
  });

  it("returns null for a product without variations", () => {
    expect(defaultPackVariation([])).toBeNull();
  });
});
