import { describe, expect, it } from "vitest";
import { getCheaperSupportProducts, getSupportProductSearch, isCoffeeProductQuestion, parseSupportProductFilters, parseSupportProductFiltersFromMessage } from "../support-products";
import type { Bean } from "../data";

const bean = (overrides: Partial<Bean> = {}): Bean => ({
  id: 1, productType: "variable", slug: "ethiopia", name: "Ethiopia Yirgacheffe",
  productTranslations: { vi: { name: "Cà phê Ethiopia Yirgacheffe", notes: "Hoa nhài, cam chanh" } },
  origin: "Yirgacheffe · Ethiopia · Washed", notes: "Jasmine, citrus", price: "100.000₫",
  tag: "SINGLE ORIGIN", variety: ["Arabica"], country: ["Ethiopia"], region: ["Yirgacheffe"],
  elevation: [], process: ["Washed"], brewMethods: ["pour-over"], weightGrams: 250, inStock: true,
  image: "https://example.com/ethiopia.jpg", images: [], wholesaleTiers: [], description: ["Floral coffee"],
  excerpt: ["A floral cup"], variations: [
    { variationId: 11, weightLabel: "250g", price: "180.000₫", weightGrams: 250, weightKnown: true, inStock: true, sku: "" },
    { variationId: 12, weightLabel: "500g", price: "330.000₫", weightGrams: 500, weightKnown: true, inStock: false, sku: "" },
  ], ...overrides,
});

describe("support product search", () => {
  it("matches the Ethi abbreviation and Vietnamese price query against product facts", () => {
    const result = getSupportProductSearch([bean()], "giá cà phê Ethi", "vi");
    expect(result.products[0]?.slug).toBe("ethiopia");
    expect(result.products[0]?.packs).toEqual([
      { weightGrams: 250, weightLabel: "250g", priceVnd: 180000, inStock: true },
      { weightGrams: 500, weightLabel: "500g", priceVnd: 330000, inStock: false },
    ]);
  });

  it("preserves Vietnamese matching and ranks product names above description-only mentions", () => {
    const named = bean();
    const mentioned = bean({ id: 2, slug: "blend", name: "Daily Muse Blend", country: [], region: [], origin: "House blend", description: ["Inspired by Ethiopian flowers"] });
    expect(getSupportProductSearch([mentioned, named], "Ethiopia", "en").products[0]?.slug).toBe("ethiopia");
    expect(getSupportProductSearch([named], "cà phê Ethiopia", "vi").products).toHaveLength(1);
  });

  it.each([
    ["en", "Ethiopia coffee price"], ["vi", "giá cà phê Ethi"], ["ru", "цена кофе Эфиопия"],
    ["hi", "इथियोपिया कॉफी की कीमत"], ["zh", "埃塞俄比亚咖啡价格"], ["ko", "에티오피아 커피 가격"], ["ja", "エチオピア コーヒー 価格"],
  ] as const)("routes product searches in %s without substring guessing", (_locale, query) => {
    expect(isCoffeeProductQuestion(query)).toBe(true);
    expect(getSupportProductSearch([bean()], query, "en").products[0]?.slug).toBe("ethiopia");
  });

  it("quotes only available real variations, then applies requested size and budget filters", () => {
    const products = [bean()];
    expect(getSupportProductSearch(products, "Ethiopia", "en", { weightGrams: 500 }).products[0]?.packs).toEqual([
      { weightGrams: 500, weightLabel: "500g", priceVnd: 330000, inStock: false },
    ]);
    expect(getSupportProductSearch(products, "Ethiopia", "en", { maxPriceVnd: 200000 }).products[0]?.packs).toHaveLength(1);
    expect(getSupportProductSearch(products, "Ethiopia", "en", { maxPriceVnd: 100000 }).products).toHaveLength(0);
  });

  it("does not invent a pack or price when weight is unknown", () => {
    const simple = bean({ productType: "simple", variations: [], weightGrams: 250, weightKnown: false });
    const card = getSupportProductSearch([simple], "Ethiopia", "en").products[0];
    expect(card?.packs).toEqual([]);
    expect(card?.priceAvailable).toBe(false);
  });

  it("parses only bounded product references and supported filters", () => {
    expect(parseSupportProductFilters({ slugs: ["ethiopia", "daily-muse-blend", "robusta-honey", "ignored"], weightGrams: 500, maxPriceVnd: 350000 })).toEqual({
      slugs: ["ethiopia", "daily-muse-blend", "robusta-honey"], weightGrams: 500, maxPriceVnd: 350000,
    });
    expect(parseSupportProductFilters({ slugs: ["../../wp-admin"], weightGrams: 999999 })).toEqual({ slugs: [] });
  });

  it("recognizes requested pack and budget filters from a follow-up", () => {
    expect(parseSupportProductFiltersFromMessage("Cà phê 500g dưới 300k")).toEqual({ weightGrams: 500, maxPriceVnd: 300000 });
  });

  it("finds cheaper in-stock alternatives from current server pack prices", () => {
    const reference = bean();
    const cheaper = bean({ id: 2, slug: "daily-muse-blend", name: "Daily Muse Blend", country: ["Ethiopia"], variations: [
      { variationId: 13, weightLabel: "250g", price: "150.000₫", weightGrams: 250, weightKnown: true, inStock: true, sku: "" },
    ] });
    expect(getCheaperSupportProducts([reference, cheaper], ["ethiopia"], "en").map((product) => product.slug)).toEqual(["daily-muse-blend"]);
  });
});
