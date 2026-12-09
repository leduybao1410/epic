import { describe, expect, it } from "vitest";
import type { Bean } from "../data";
import {
  BREW_PARAM,
  BREW_PRESET_DEFAULTS,
  COUNTRY_PARAM,
  FEATURED_ORIGINS,
  TASTE_DEFAULT_BREW,
  TASTE_PARAM,
  isBlendBean,
  isRobustaBean,
  isSingleOriginNonRobusta,
  matchesOriginCountry,
  matchesTasteProfile,
  parseBrewPreset,
  parseOriginCountry,
  parseTasteProfile,
  partitionBeansByTaste,
  recommendBeansForTaste,
} from "../coffee-recommendations";

function makeBean(overrides: Partial<Bean> & Pick<Bean, "id" | "slug" | "name">): Bean {
  return {
    origin: "",
    notes: "",
    price: "150.000đ",
    tag: "SINGLE ORIGIN",
    variety: ["Arabica"],
    country: ["Vietnam"],
    region: [],
    elevation: [],
    process: [],
    brewMethods: [],
    weightGrams: 250,
    inStock: true,
    image: null,
    images: [],
    wholesaleTiers: [],
    description: [],
    excerpt: [],
    variations: [],
    ...overrides,
  };
}

const cozyBlend = makeBean({
  id: 101,
  slug: "cozy-blend",
  name: "Cozy Blend",
  tag: "BLEND",
  variety: ["Arabica", "Robusta"],
  country: ["Vietnam", "Brazil"],
  origin: "BLEND · VIETNAM + BRAZIL",
});

const dailyMuseBlend = makeBean({
  id: 102,
  slug: "daily-muse-blend",
  name: "Daily Muse Blend",
  tag: "BLEND",
  variety: ["Arabica", "Robusta"],
  country: ["Vietnam"],
  origin: "BLEND · ARABICA + ROBUSTA",
});

const outOfStockBlend = makeBean({
  id: 103,
  slug: "espresso-house-blend",
  name: "Espresso House Blend",
  tag: "BLEND",
  variety: ["Arabica"],
  country: ["Brazil"],
  inStock: false,
});

const kenyaKiambu = makeBean({
  id: 201,
  slug: "kenya-kiambu",
  name: "Kenya Kiambu",
  tag: "SIGNATURE",
  variety: ["SL28", "SL34"],
  country: ["Kenya"],
  origin: "KIAMBU, KENYA · WASHED",
});

const colombiaParaiso = makeBean({
  id: 202,
  slug: "colombia-paraiso",
  name: "Colombia Paraiso",
  tag: "SIGNATURE",
  variety: ["Castillo"],
  country: ["Colombia"],
  origin: "CAUCA, COLOMBIA · DOUBLE ANAEROBIC",
});

const ethiopiaGuji = makeBean({
  id: 203,
  slug: "ethiopia-guji",
  name: "Ethiopia Guji",
  tag: "SINGLE ORIGIN",
  variety: ["Heirloom"],
  country: ["Ethiopia"],
  origin: "GUJI, ETHIOPIA · NATURAL",
});

const vietnamArabica = makeBean({
  id: 204,
  slug: "arabica-cau-dat",
  name: "Vietnam Arabica Cầu Đất",
  tag: "SINGLE ORIGIN",
  variety: ["Arabica"],
  country: ["Vietnam"],
  origin: "CẦU ĐẤT · WASHED",
});

const vietnamArabicaSecond = makeBean({
  id: 205,
  slug: "arabica-da-lat-honey",
  name: "Vietnam Arabica Đà Lạt Honey",
  tag: "SINGLE ORIGIN",
  variety: ["Catimor"],
  country: ["Vietnam"],
  origin: "ĐÀ LẠT · HONEY",
});

const brazilSingleOrigin = makeBean({
  id: 206,
  slug: "brazil-mogiana",
  name: "Brazil Mogiana",
  tag: "SINGLE ORIGIN",
  variety: ["Bourbon"],
  country: ["Brazil"],
  origin: "MOGIANA, BRAZIL · NATURAL",
});

const robustaNatural = makeBean({
  id: 301,
  slug: "robusta-natural",
  name: "Robusta Natural",
  tag: "SINGLE ORIGIN",
  variety: ["Robusta"],
  country: ["Vietnam"],
});

const robustaHoney = makeBean({
  id: 302,
  slug: "robusta-honey",
  name: "Robusta Honey",
  tag: "EVERYDAY",
  variety: ["Fine Robusta"],
  country: ["Vietnam"],
});

const robustaRedHoney = makeBean({
  id: 303,
  slug: "robusta-red-honey-95-97",
  name: "Robusta Red Honey 95-97",
  tag: "SIGNATURE",
  variety: [],
  country: ["Vietnam"],
});

const robustaCuli = makeBean({
  id: 304,
  slug: "robusta-culi-viet-nam",
  name: "Culi Việt Nam",
  tag: "SINGLE ORIGIN",
  variety: [],
  country: [],
  origin: "BẢO LỘC · NATURAL",
});

const cascara = makeBean({
  id: 444,
  slug: "cascara-tra-vo-qua-ca-phe",
  name: "Cascara - Trà Vỏ Quả Cà Phê",
  tag: "SINGLE ORIGIN",
  variety: ["Arabica"],
  country: ["Vietnam"],
});

describe("coffee-recommendations constants & parsers", () => {
  it("exports expected query parameter names, featured origins, and defaults", () => {
    expect(TASTE_PARAM).toBe("taste");
    expect(COUNTRY_PARAM).toBe("country");
    expect(BREW_PARAM).toBe("brew");
    expect(FEATURED_ORIGINS).toEqual([
      "Vietnam",
      "Brazil",
      "Ethiopia",
      "Kenya",
      "Colombia",
    ]);
    expect(BREW_PRESET_DEFAULTS).toEqual({
      phin: { grind: "phin", roasting: "phin" },
      espresso: { grind: "may", roasting: "espresso" },
      pourover: { grind: "hat", roasting: "pourover" },
      coldbrew: { grind: "coldbrew", roasting: "coldbrew" },
    });
    expect(TASTE_DEFAULT_BREW).toEqual({
      "phin-espresso": "phin",
      "pourover-coldbrew": "pourover",
    });
  });

  it("parses taste profiles safely", () => {
    expect(parseTasteProfile("phin-espresso")).toBe("phin-espresso");
    expect(parseTasteProfile("  POUROVER-COLDBREW  ")).toBe("pourover-coldbrew");
    expect(parseTasteProfile(["phin-espresso", "pourover-coldbrew"])).toBe("phin-espresso");
    expect(parseTasteProfile("invalid")).toBeNull();
    expect(parseTasteProfile("")).toBeNull();
    expect(parseTasteProfile(null)).toBeNull();
    expect(parseTasteProfile(undefined)).toBeNull();
  });

  it("parses brew presets safely", () => {
    expect(parseBrewPreset("phin")).toBe("phin");
    expect(parseBrewPreset("ESPRESSO")).toBe("espresso");
    expect(parseBrewPreset(" pourover ")).toBe("pourover");
    expect(parseBrewPreset(["coldbrew", "phin"])).toBe("coldbrew");
    expect(parseBrewPreset("pour-over")).toBeNull();
    expect(parseBrewPreset(undefined)).toBeNull();
  });

  it("parses origin country strings safely", () => {
    expect(parseOriginCountry("Ethiopia")).toBe("Ethiopia");
    expect(parseOriginCountry("  Brazil  ")).toBe("Brazil");
    expect(parseOriginCountry(["Kenya", "Vietnam"])).toBe("Kenya");
    expect(parseOriginCountry("   ")).toBeNull();
    expect(parseOriginCountry(null)).toBeNull();
  });
});

describe("taste profile classification", () => {
  it("matches blends (including Arabica+Robusta blends) to phin-espresso and never to pourover-coldbrew", () => {
    for (const blend of [cozyBlend, dailyMuseBlend, outOfStockBlend]) {
      expect(isBlendBean(blend)).toBe(true);
      expect(matchesTasteProfile(blend, "phin-espresso")).toBe(true);
      expect(matchesTasteProfile(blend, "pourover-coldbrew")).toBe(false);
      expect(isSingleOriginNonRobusta(blend)).toBe(false);
    }
  });

  it("matches SINGLE ORIGIN and SIGNATURE non-Robusta coffees to pourover-coldbrew", () => {
    for (const singleOrigin of [
      kenyaKiambu,
      colombiaParaiso,
      ethiopiaGuji,
      vietnamArabica,
      brazilSingleOrigin,
    ]) {
      expect(isSingleOriginNonRobusta(singleOrigin)).toBe(true);
      expect(matchesTasteProfile(singleOrigin, "pourover-coldbrew")).toBe(true);
      expect(matchesTasteProfile(singleOrigin, "phin-espresso")).toBe(false);
    }
  });

  it("strictly excludes Robusta single origins from pourover-coldbrew and places them in other", () => {
    const robustas = [robustaNatural, robustaHoney, robustaRedHoney, robustaCuli];
    for (const robusta of robustas) {
      expect(isRobustaBean(robusta)).toBe(true);
      expect(isSingleOriginNonRobusta(robusta)).toBe(false);
      expect(matchesTasteProfile(robusta, "pourover-coldbrew")).toBe(false);
      expect(matchesTasteProfile(robusta, "phin-espresso")).toBe(false);
    }

    const partitioned = partitionBeansByTaste([
      outOfStockBlend,
      cozyBlend,
      kenyaKiambu,
      ...robustas,
      cascara,
    ]);
    expect(partitioned.phinEspresso.map((b) => b.slug)).toEqual([
      "cozy-blend",
      "espresso-house-blend",
    ]);
    expect(partitioned.pouroverColdbrew.map((b) => b.slug)).toEqual(["kenya-kiambu"]);
    expect(partitioned.other.map((b) => b.slug)).toEqual([
      "robusta-natural",
      "robusta-honey",
      "robusta-red-honey-95-97",
      "robusta-culi-viet-nam",
      "cascara-tra-vo-qua-ca-phe",
    ]);
  });

  it("excludes Cascara from pourover-coldbrew and places it in other", () => {
    expect(isSingleOriginNonRobusta(cascara)).toBe(false);
    expect(matchesTasteProfile(cascara, "pourover-coldbrew")).toBe(false);
    expect(matchesTasteProfile(cascara, "phin-espresso")).toBe(false);

    const partitioned = partitionBeansByTaste([cascara, ethiopiaGuji]);
    expect(partitioned.pouroverColdbrew.map((b) => b.slug)).toEqual(["ethiopia-guji"]);
    expect(partitioned.other.map((b) => b.slug)).toEqual(["cascara-tra-vo-qua-ca-phe"]);
  });
});

describe("matchesOriginCountry", () => {
  it("matches Vietnam, Brazil (including Brazil blends), Ethiopia, Kenya, and Colombia", () => {
    expect(matchesOriginCountry(vietnamArabica, "Vietnam")).toBe(true);
    expect(matchesOriginCountry(vietnamArabica, "vietnam")).toBe(true);
    expect(matchesOriginCountry(cozyBlend, "Brazil")).toBe(true);
    expect(matchesOriginCountry(cozyBlend, "Vietnam")).toBe(true);
    expect(matchesOriginCountry(brazilSingleOrigin, "Brazil")).toBe(true);
    expect(matchesOriginCountry(ethiopiaGuji, "Ethiopia")).toBe(true);
    expect(matchesOriginCountry(kenyaKiambu, "Kenya")).toBe(true);
    expect(matchesOriginCountry(colombiaParaiso, "Colombia")).toBe(true);

    expect(matchesOriginCountry(kenyaKiambu, "Ethiopia")).toBe(false);
    expect(matchesOriginCountry(kenyaKiambu, "")).toBe(false);
  });

  it("falls back to origin, name, or slug when bean.country is empty", () => {
    const noCountryAttr = makeBean({
      id: 501,
      slug: "guji-ethiopia-washed",
      name: "Ethiopia Sidamo",
      country: [],
      origin: "SIDAMO, ETHIOPIA · WASHED",
    });

    expect(matchesOriginCountry(noCountryAttr, "Ethiopia")).toBe(true);
    expect(matchesOriginCountry(robustaCuli, "Vietnam")).toBe(true);
    expect(matchesOriginCountry(noCountryAttr, "Kenya")).toBe(false);
  });
});

describe("recommendBeansForTaste", () => {
  it("spreads picks across distinct countries when diverseOrigins is enabled", () => {
    const catalog = [
      vietnamArabica,
      vietnamArabicaSecond,
      brazilSingleOrigin,
      colombiaParaiso,
      ethiopiaGuji,
      kenyaKiambu,
      robustaNatural,
      cozyBlend,
      cascara,
    ];

    const topFour = recommendBeansForTaste(catalog, "pourover-coldbrew", {
      inStockOnly: true,
      diverseOrigins: true,
      limit: 4,
    });

    expect(topFour.map((b) => b.slug)).toEqual([
      "ethiopia-guji",
      "kenya-kiambu",
      "colombia-paraiso",
      "arabica-cau-dat",
    ]);

    const allSix = recommendBeansForTaste(catalog, "pourover-coldbrew", {
      inStockOnly: true,
      diverseOrigins: true,
      limit: 6,
    });
    expect(allSix.map((b) => b.slug)).toEqual([
      "ethiopia-guji",
      "kenya-kiambu",
      "colombia-paraiso",
      "arabica-cau-dat",
      "brazil-mogiana",
      "arabica-da-lat-honey",
    ]);
  });

  it("prioritizes in-stock beans before out-of-stock beans and honors inStockOnly", () => {
    const outOfStockEthiopia = makeBean({
      ...ethiopiaGuji,
      inStock: false,
    });
    const catalog = [
      outOfStockEthiopia,
      vietnamArabica,
      vietnamArabicaSecond,
      kenyaKiambu,
    ];

    const withOutOfStock = recommendBeansForTaste(catalog, "pourover-coldbrew", {
      diverseOrigins: true,
      limit: 3,
    });
    expect(withOutOfStock.map((b) => b.slug)).toEqual([
      "kenya-kiambu",
      "arabica-cau-dat",
      "arabica-da-lat-honey",
    ]);

    const blendsInStockOnly = recommendBeansForTaste(
      [outOfStockBlend, cozyBlend, dailyMuseBlend],
      "phin-espresso",
      { inStockOnly: true },
    );
    expect(blendsInStockOnly.map((b) => b.slug)).toEqual([
      "cozy-blend",
      "daily-muse-blend",
    ]);
  });
});
