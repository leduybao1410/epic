import { describe, expect, it } from "vitest";
import { nextImageStage } from "./reliable-image-state";

describe("nextImageStage", () => {
  it("tries the direct source once after an optimized image fails", () => {
    expect(nextImageStage("optimized", true)).toBe("original");
  });

  it("uses the placeholder after the direct source fails", () => {
    expect(nextImageStage("original", true)).toBe("placeholder");
  });

  it("uses the placeholder immediately when a source cannot be fetched directly", () => {
    expect(nextImageStage("optimized", false)).toBe("placeholder");
  });

  it("does not retry after the placeholder is shown", () => {
    expect(nextImageStage("placeholder", true)).toBe("placeholder");
  });
});
