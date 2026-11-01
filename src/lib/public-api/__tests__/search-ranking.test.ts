import { describe, expect, it } from "vitest";
import { normalizeSearchText, rankSearchDocuments } from "../search-ranking";

const docs = [
  { id: "coffee:robusta-phin", type: "coffee", title: "Robusta Natural", keywords: ["phin", "Vietnam", "coffee", "cà phê"], body: "Bold chocolate notes, phin brewing" },
  { id: "news:phin-guide", type: "news", title: "A guide to Vietnamese phin", keywords: ["brewing", "coffee"], body: "How to brew coffee with a phin filter" },
  { id: "coffee:arabica", type: "coffee", title: "Arabica Ethiopia", keywords: ["pour over", "coffee"], body: "Floral notes, washed Ethiopian arabica" },
  { id: "service:oem", type: "service", title: "Private label OEM", keywords: ["wholesale", "packaging"], body: "OEM coffee packaging for brands" },
  { id: "faq:shipping", type: "faq", title: "Shipping across Vietnam", keywords: ["delivery"], body: "We ship coffee nationwide" },
  { id: "store:hours", type: "store", title: "Cafe opening hours", keywords: ["address"], body: "Open daily in Ho Chi Minh City" },
  { id: "menu:espresso", type: "menu", title: "Espresso bar", keywords: ["café"], body: "Espresso drinks at our coffee shop" },
];

const evaluationQueries = [
  ["robusta", "coffee:robusta-phin"], ["robusta natural", "coffee:robusta-phin"], ["phin", "coffee:robusta-phin"],
  ["Vietnam robusta", "coffee:robusta-phin"], ["cà phê robusta", "coffee:robusta-phin"], ["ca phe robusta", "coffee:robusta-phin"],
  ["coffee robusta", "coffee:robusta-phin"], ["chocolate robusta", "coffee:robusta-phin"], ["natural phin", "coffee:robusta-phin"],
  ["robusta Vietnam", "coffee:robusta-phin"], ["arabica", "coffee:arabica"], ["Ethiopia", "coffee:arabica"],
  ["Arabica Ethiopia", "coffee:arabica"], ["pour over", "coffee:arabica"], ["washed Ethiopian", "coffee:arabica"],
  ["coffee arabica", "coffee:arabica"], ["floral arabica", "coffee:arabica"], ["Ethiopia pour over", "coffee:arabica"],
  ["cà phê arabica", "coffee:arabica"], ["arabica notes", "coffee:arabica"], ["Vietnamese phin", "news:phin-guide"],
  ["phin guide", "news:phin-guide"], ["brew coffee phin", "news:phin-guide"], ["coffee brewing", "news:phin-guide"],
  ["filter phin", "news:phin-guide"], ["private label OEM", "service:oem"], ["OEM packaging", "service:oem"],
  ["wholesale OEM", "service:oem"], ["coffee brands OEM", "service:oem"], ["OEM coffee", "service:oem"],
  ["shipping Vietnam", "faq:shipping"], ["delivery nationwide", "faq:shipping"], ["shipping nationwide", "faq:shipping"],
  ["shipping coffee", "faq:shipping"], ["delivery Vietnam", "faq:shipping"], ["cafe hours", "store:hours"],
  ["opening hours cafe", "store:hours"], ["Ho Chi Minh hours", "store:hours"], ["espresso bar", "menu:espresso"],
  ["coffee shop espresso", "menu:espresso"],
] as const;

describe("site search ranking", () => {
  it("folds Vietnamese accents including đ while preserving other scripts", () => {
    expect(normalizeSearchText("Đậm cà phê — 東京")).toBe("dam ca phe 東京");
  });

  it("ranks title phrase hits above keyword and body hits across types", () => {
    const result = rankSearchDocuments(docs, "Vietnamese phin");
    expect(result.map((item) => item.id)).toEqual(["news:phin-guide", "coffee:robusta-phin"]);
  });

  it("does not match a query as an arbitrary substring", () => {
    expect(rankSearchDocuments(docs, "rob")).toHaveLength(0);
  });

  it("uses stable IDs to break equal-score ties", () => {
    const tied = [docs[2], docs[0]];
    expect(rankSearchDocuments(tied, "chocolate").map((item) => item.id)).toEqual(["coffee:robusta-phin"]);
    expect(rankSearchDocuments([...docs, { ...docs[0], id: "coffee:robusta-alt" }], "robusta natural").map((item) => item.id))
      .toEqual(["coffee:robusta-alt", "coffee:robusta-phin"]);
  });

  it("keeps the expected source in the top three for the EN/VI search fixture", () => {
    const hits = evaluationQueries.filter(([query, expectedId]) =>
      !rankSearchDocuments(docs, query).slice(0, 3).some((item) => item.id === expectedId),
    );
    expect(evaluationQueries).toHaveLength(40);
    expect(hits).toEqual([]);
  });

  it("matches word prefixes only when prefix mode is requested", () => {
    expect(rankSearchDocuments(docs, "rob")).toHaveLength(0);
    expect(rankSearchDocuments(docs, "rob", { prefix: true }).map((item) => item.id)).toContain(
      "coffee:robusta-phin",
    );
    expect(rankSearchDocuments(docs, "ethio", { prefix: true }).map((item) => item.id)).toContain(
      "coffee:arabica",
    );
  });

  it("ranks a whole-word hit above a prefix-only hit in prefix mode", () => {
    const prefixDocs = [
      { id: "coffee:robustas", type: "coffee", title: "Robustas from Brazil", keywords: [], body: "" },
      { id: "coffee:robusta", type: "coffee", title: "Robusta Natural", keywords: [], body: "" },
    ];
    const ids = rankSearchDocuments(prefixDocs, "robusta", { prefix: true }).map((item) => item.id);
    expect(ids[0]).toBe("coffee:robusta");
  });
});
