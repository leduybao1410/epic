import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchProductVariations, clearProductVariationCache } from "../product-variations-client";

describe("fetchProductVariations", () => {
  afterEach(() => {
    clearProductVariationCache();
    vi.unstubAllGlobals();
  });

  it("coalesces duplicate requests and caches successful data for 60 seconds", async () => {
    const response = { variations: { 42: [{ variationId: 7, weightLabel: "250g" }] } };
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => response });
    vi.stubGlobal("fetch", fetchMock);

    const [first, second] = await Promise.all([
      fetchProductVariations(42),
      fetchProductVariations(42),
    ]);
    expect(first).toEqual(response.variations[42]);
    expect(second).toEqual(response.variations[42]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await fetchProductVariations(42);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
