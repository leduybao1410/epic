import { describe, expect, it } from "vitest";
import { defaultPackVariation, findOverRequestedPack, packVariationFromSizeParam } from "@/lib/data";
import type { PackVariation } from "@/lib/data";
import {
  FLASH_SALE_SLUG,
  flashSaleBannerHref,
  flashSalePackSizeQuery,
  flashSaleProductUrl,
  resolveFlashSaleOffer,
} from "@/lib/flash-sale";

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

describe("flashSaleProductUrl", () => {
  it("builds the absolute product URL on the live domain, per locale", () => {
    expect(flashSaleProductUrl("vi")).toBe(
      "https://epicroastery.coffee/vi/coffee/kenya-kiambu-kiratina",
    );
    expect(flashSaleProductUrl("ja", "another-coffee")).toBe(
      "https://epicroastery.coffee/ja/coffee/another-coffee",
    );
  });
});

describe("flashSalePackSizeQuery", () => {
  it("names the promoted pack so the CTA opens on it", () => {
    const offer = resolveFlashSaleOffer({ slug: FLASH_SALE_SLUG, variations: [sampleOnSale] });
    expect(offer).not.toBeNull();
    expect(flashSalePackSizeQuery(offer!)).toBe("package-size=12g");
  });
});

describe("flashSaleBannerHref", () => {
  it("points at the absolute product URL with the promoted pack", () => {
    const offer = resolveFlashSaleOffer({ slug: FLASH_SALE_SLUG, variations: [sampleOnSale] });
    expect(offer).not.toBeNull();
    expect(flashSaleBannerHref("en", offer!)).toBe(
      "https://epicroastery.coffee/en/coffee/kenya-kiambu-kiratina?package-size=12g",
    );
  });
});

describe("packVariationFromSizeParam", () => {
  const bags = [
    pack({ variationId: 880, weightGrams: 12, weightLabel: "12g" }),
    pack({ variationId: 436, weightGrams: 250, weightLabel: "250g" }),
    pack({ variationId: 500, weightGrams: 1000, weightLabel: "1kg" }),
  ];

  it("selects the pack a campaign link names, in every form a URL may use", () => {
    expect(packVariationFromSizeParam(bags, "12g")?.variationId).toBe(880);
    expect(packVariationFromSizeParam(bags, "12")?.variationId).toBe(880);
    expect(packVariationFromSizeParam(bags, " 250 G ")?.variationId).toBe(436);
    expect(packVariationFromSizeParam(bags, "1kg")?.variationId).toBe(500);
    expect(packVariationFromSizeParam(bags, "1000")?.variationId).toBe(500);
    expect(packVariationFromSizeParam(bags, ["12g", "250g"])?.variationId).toBe(880);
  });

  it("falls back to the default pack when the parameter is absent or unusable", () => {
    expect(packVariationFromSizeParam(bags, null)).toBeNull();
    expect(packVariationFromSizeParam(bags, undefined)).toBeNull();
    expect(packVariationFromSizeParam(bags, "")).toBeNull();
    expect(packVariationFromSizeParam(bags, "999g")).toBeNull();
    expect(packVariationFromSizeParam([], "12g")).toBeNull();
  });

  it("ignores a pack that is out of stock", () => {
    const soldOut = [
      pack({ variationId: 880, weightGrams: 12, weightLabel: "12g", inStock: false }),
      pack({ variationId: 436, weightGrams: 250, weightLabel: "250g" }),
    ];
    expect(packVariationFromSizeParam(soldOut, "12g")).toBeNull();
  });
});

describe("findOverRequestedPack", () => {
  const pack = (quantity: number, variationId = 880) => ({
    variationId,
    name: "Kenya — Kiambu Kiratina",
    weightLabel: "12g",
    quantity,
    stockLeft: 10,
  });

  it("allows up to the remaining stock", () => {
    expect(findOverRequestedPack([pack(10)])).toBeNull();
  });

  it("rejects a single line above the remaining stock", () => {
    expect(findOverRequestedPack([pack(11)])).toMatchObject({ requested: 11, stockLeft: 10 });
  });

  it("adds up the same pack across cart lines", () => {
    expect(findOverRequestedPack([pack(6), pack(6)])).toMatchObject({ requested: 12, stockLeft: 10 });
    expect(findOverRequestedPack([pack(5), pack(5)])).toBeNull();
  });

  it("ignores packs WooCommerce does not track stock for", () => {
    expect(findOverRequestedPack([{ ...pack(500), stockLeft: null }])).toBeNull();
  });
});
