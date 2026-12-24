import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { CATEGORY_MAP, resolveNewsCategory } from "@/lib/news";

/** Mirrors `JOURNAL_CATEGORIES` in wordpress-rust `crates/epic-seo/src/lib.rs`. */
const RUST_JOURNAL_CATEGORIES = [
  "roastery-update",
  "bean-release",
  "event",
  "press",
  "coffee-origin",
  "retail",
  "b2b-roasting",
  "oem-packaging",
  "cafe-setup",
  "barista-training",
  "equipment",
] as const;

describe("journal category mapping", () => {
  it("maps all 11 canonical Rust pipeline categories to themselves", () => {
    for (const category of RUST_JOURNAL_CATEGORIES) {
      expect(CATEGORY_MAP[category]).toBe(category);
    }
  });

  it("keeps legacy Vietnamese category aliases mapped", () => {
    expect(CATEGORY_MAP["ca-phe-vung-trong"]).toBe("coffee-origin");
    expect(CATEGORY_MAP["ban-le-ca-phe"]).toBe("retail");
    expect(CATEGORY_MAP["rang-ca-phe-b2b"]).toBe("b2b-roasting");
    expect(CATEGORY_MAP["dong-goi-oem"]).toBe("oem-packaging");
    expect(CATEGORY_MAP["setup-quan-ca-phe"]).toBe("cafe-setup");
    expect(CATEGORY_MAP["dao-tao-pha-che"]).toBe("barista-training");
    expect(CATEGORY_MAP["may-moc-sua-chua"]).toBe("equipment");
  });

  it("chooses the first recognized category when an unknown term comes first", () => {
    expect(resolveNewsCategory(["uncategorized", "equipment"])).toBe("equipment");
    expect(resolveNewsCategory(["misc", "unknown", "retail", "event"])).toBe("retail");
    expect(resolveNewsCategory([null, "custom-taxonomy", "may-moc-sua-chua"])).toBe("equipment");
  });

  it("excludes posts whose categories are wholly unknown", () => {
    expect(resolveNewsCategory(["uncategorized"])).toBeUndefined();
    expect(resolveNewsCategory(["custom-a", "custom-b"])).toBeUndefined();
    expect(resolveNewsCategory([])).toBeUndefined();
  });
});
