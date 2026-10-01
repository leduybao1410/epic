import { describe, expect, it, vi } from "vitest";
import { fetchAllWordPressPages } from "../wp-pagination";

describe("fetchAllWordPressPages", () => {
  it("fetches every page and preserves WordPress page order", async () => {
    const fetchPage = vi.fn(async (page: number) => ({
      items: page === 1 ? ["newest", "middle"] : ["oldest"],
      totalPages: 2,
    }));

    await expect(fetchAllWordPressPages(fetchPage)).resolves.toEqual([
      "newest",
      "middle",
      "oldest",
    ]);
    expect(fetchPage).toHaveBeenCalledTimes(2);
    expect(fetchPage).toHaveBeenNthCalledWith(1, 1);
    expect(fetchPage).toHaveBeenNthCalledWith(2, 2);
  });

  it("fails the whole collection when a later page fails", async () => {
    const fetchPage = vi.fn(async (page: number) => {
      if (page === 2) throw new Error("WordPress page 2 failed");
      return { items: ["newest"], totalPages: 2 };
    });

    await expect(fetchAllWordPressPages(fetchPage)).rejects.toThrow(
      "WordPress page 2 failed",
    );
  });

  it("rejects invalid page counts instead of silently returning a partial list", async () => {
    const fetchPage = vi.fn(async () => ({ items: ["newest"], totalPages: 0 }));

    await expect(fetchAllWordPressPages(fetchPage)).rejects.toThrow(
      "Invalid WordPress pagination metadata",
    );
  });
});
