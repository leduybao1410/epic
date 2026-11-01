import { describe, expect, it } from "vitest";
import { mergeHeaderResults } from "@/lib/header-search";

type Hit = { id: string; type: string };

function bucket(type: string, count: number): { type: string; results: Hit[] } {
  return {
    type,
    results: Array.from({ length: count }, (_, index) => ({ id: `${type}-${index}`, type })),
  };
}

describe("mergeHeaderResults", () => {
  it("keeps coffee in the window even when news matched more", () => {
    const merged = mergeHeaderResults(
      [bucket("coffee", 6), bucket("news", 10), bucket("menu", 3)],
      8,
    );
    expect(merged.filter((item) => item.type === "coffee")).toHaveLength(5);
    expect(merged.filter((item) => item.type === "news")).toHaveLength(2);
    expect(merged.filter((item) => item.type === "menu")).toHaveLength(1);
    expect(merged).toHaveLength(8);
  });

  it("fills slots a sparse type leaves empty with the next best matches", () => {
    const merged = mergeHeaderResults(
      [bucket("coffee", 2), bucket("news", 6), bucket("menu", 0)],
      8,
    );
    expect(merged.filter((item) => item.type === "coffee")).toHaveLength(2);
    expect(merged.filter((item) => item.type === "news")).toHaveLength(6);
    expect(merged).toHaveLength(8);
  });

  it("orders coffee first, then news, then menu", () => {
    const merged = mergeHeaderResults(
      [bucket("coffee", 2), bucket("news", 2), bucket("menu", 2)],
      8,
    );
    expect(merged.map((item) => item.type)).toEqual([
      "coffee", "coffee", "news", "news", "menu", "menu",
    ]);
  });

  it("returns fewer than the limit when the catalogue has fewer matches", () => {
    const merged = mergeHeaderResults([bucket("coffee", 1), bucket("news", 1), bucket("menu", 0)], 8);
    expect(merged).toHaveLength(2);
  });

  it("returns nothing for an empty result set or a zero limit", () => {
    expect(mergeHeaderResults([], 8)).toEqual([]);
    expect(mergeHeaderResults([bucket("coffee", 3)], 0)).toEqual([]);
  });
});
