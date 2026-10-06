import { describe, expect, it } from "vitest";
import { sanitizeShippingNote, SHIPPING_NOTE_MAX_LENGTH } from "@/lib/shippingNote";

describe("sanitizeShippingNote", () => {
  it("returns empty for non-string or blank input", () => {
    expect(sanitizeShippingNote(undefined)).toBe("");
    expect(sanitizeShippingNote(null)).toBe("");
    expect(sanitizeShippingNote(42)).toBe("");
    expect(sanitizeShippingNote("   \n\t  ")).toBe("");
  });

  it("trims and collapses whitespace/newlines into single spaces", () => {
    expect(sanitizeShippingNote("  Gọi trước khi giao\n\nngoài giờ  ")).toBe(
      "Gọi trước khi giao ngoài giờ",
    );
  });

  it("strips control characters", () => {
    expect(sanitizeShippingNote("ghi\u0000chú\u0007")).toBe("ghi chú");
  });

  it("caps long notes at the shared limit", () => {
    const out = sanitizeShippingNote("x".repeat(400));
    expect(out).toHaveLength(SHIPPING_NOTE_MAX_LENGTH);
  });

  it("does not leave a trailing space after truncation", () => {
    const out = sanitizeShippingNote(`${"a".repeat(SHIPPING_NOTE_MAX_LENGTH - 1)} b`);
    expect(out.endsWith(" ")).toBe(false);
    expect(out).toHaveLength(SHIPPING_NOTE_MAX_LENGTH - 1);
  });
});
