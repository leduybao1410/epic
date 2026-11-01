import { describe, expect, it } from "vitest";
import type { Bean, BrewMethod } from "@/lib/data";
import { beanMatchesQuery, buildBeanSearchText, matchesSearchTokens, tokenizeQuery } from "@/lib/product-search";

function bean(overrides: Partial<Bean> = {}): Bean {
  return {
    id: 1,
    slug: "robusta-natural",
    name: "Robusta Natural",
    origin: "BẢO LỘC · NATURAL",
    notes: "Dark chocolate, roasted almond",
    price: "150.000₫",
    tag: "EVERYDAY",
    variety: ["Robusta"],
    country: ["Vietnam"],
    region: ["Bảo Lộc"],
    elevation: ["600–1000m"],
    process: ["Natural"],
    brewMethods: ["phin"] as BrewMethod[],
    weightGrams: 250,
    inStock: true,
    image: null,
    images: [],
    wholesaleTiers: [],
    description: ["A daily robusta."],
    excerpt: [],
    variations: [],
    ...overrides,
  };
}

const copy = { name: "Robusta Natural", notes: "Sô-cô-la đen, hạnh nhân rang" };

describe("tokenizeQuery", () => {
  it("folds Vietnamese accents and đ", () => {
    expect(tokenizeQuery("Cà Phê Đậm")).toEqual(["ca", "phe", "dam"]);
  });

  it("ignores punctuation and collapses whitespace", () => {
    expect(tokenizeQuery("  robusta,  natural!! ")).toEqual(["robusta", "natural"]);
  });

  it("returns no tokens for a blank or punctuation-only query", () => {
    expect(tokenizeQuery("")).toEqual([]);
    expect(tokenizeQuery("   ")).toEqual([]);
    expect(tokenizeQuery("— !!!")).toEqual([]);
  });

  it("drops single Latin letters but keeps single CJK characters", () => {
    expect(tokenizeQuery("a")).toEqual([]);
    expect(tokenizeQuery("茶")).toEqual(["茶"]);
  });

  it("clips long queries instead of failing", () => {
    const tokens = tokenizeQuery("robusta ".repeat(40));
    expect(tokens.length).toBeLessThanOrEqual(10);
    expect(tokens[0]).toBe("robusta");
  });
});

describe("matchesSearchTokens", () => {
  const haystack = "robusta natural bao loc vietnam robusta phin dark chocolate";

  it("treats an empty token list as no search", () => {
    expect(matchesSearchTokens(haystack, [])).toBe(true);
  });

  it("is order independent", () => {
    expect(matchesSearchTokens(haystack, ["natural", "robusta"])).toBe(true);
    expect(matchesSearchTokens(haystack, ["robusta", "natural"])).toBe(true);
  });

  it("matches partial words", () => {
    expect(matchesSearchTokens(haystack, ["eth"])).toBe(false);
    expect(matchesSearchTokens(haystack, ["rob"])).toBe(true);
  });

  it("fails when any token is missing", () => {
    expect(matchesSearchTokens(haystack, ["robusta", "arabica"])).toBe(false);
  });
});

describe("buildBeanSearchText", () => {
  it("combines localized copy with raw WooCommerce attributes", () => {
    const text = buildBeanSearchText(bean(), copy, ["Hàng ngày"]);
    for (const expected of [
      "robusta natural",
      "so co la den",
      "bao loc",
      "vietnam",
      "natural",
      "phin",
      "hang ngay",
      "robusta natural",
    ]) {
      expect(text).toContain(expected);
    }
  });
});

describe("beanMatchesQuery", () => {
  const subject = bean();

  it("matches a blank query", () => {
    expect(beanMatchesQuery(subject, copy, "   ")).toBe(true);
  });

  it("matches by name with and without accents", () => {
    expect(beanMatchesQuery(subject, copy, "robusta")).toBe(true);
    expect(beanMatchesQuery(subject, copy, "Robusta Natural")).toBe(true);
  });

  it("matches by tasting notes in the active locale", () => {
    expect(beanMatchesQuery(subject, copy, "sô-cô-la")).toBe(true);
    expect(beanMatchesQuery(subject, copy, "chocolate")).toBe(true);
  });

  it("matches by origin, region, country, process, variety and brew method", () => {
    const cases: Array<[string, boolean]> = [
      ["bao loc", true],
      ["vietnam", true],
      ["natural", true],
      ["robusta", true],
      ["arabica", false],
      ["phin", true],
      ["600", true],
      ["ethiopia", false],
    ];
    for (const [query, expected] of cases) {
      expect(beanMatchesQuery(subject, copy, query), query).toBe(expected);
    }
  });

  it("matches the translated tier label passed as an extra term", () => {
    expect(beanMatchesQuery(subject, copy, "đặc trưng")).toBe(false);
    expect(beanMatchesQuery(subject, copy, "đặc trưng", ["Đặc trưng"])).toBe(true);
  });

  it("requires every token, in any order", () => {
    expect(beanMatchesQuery(subject, copy, "robusta chocolate")).toBe(true);
    expect(beanMatchesQuery(subject, copy, "chocolate robusta")).toBe(true);
    expect(beanMatchesQuery(subject, copy, "robusta ethiopia")).toBe(false);
  });

  it("matches CJK single characters", () => {
    const japanese = bean({ name: "エチオピア モカ", notes: "花果実" });
    expect(beanMatchesQuery(japanese, { name: "エチオピア モカ", notes: "花果実" }, "花")).toBe(true);
  });
});
