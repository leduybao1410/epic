import { describe, expect, it } from "vitest";
import { getSupportTranscriptCards, redactSupportTranscript } from "../support-chat-recording";

describe("support chat transcript redaction", () => {
  it("masks contact details, order codes, identifying links, and labeled secrets", () => {
    const input = "Email me at guest@example.com, call +84 912 345 678, order EPIC-7K3M9X, https://track.example/parcel/123?token=abc, OTP: 482901";
    const output = redactSupportTranscript(input);

    expect(output).not.toContain("guest@example.com");
    expect(output).not.toContain("912 345 678");
    expect(output).not.toContain("EPIC-7K3M9X");
    expect(output).not.toContain("track.example");
    expect(output).not.toContain("482901");
    expect(output).toContain("[redacted]");
  });

  it("keeps ordinary support text and does not redact ordinary prices", () => {
    expect(redactSupportTranscript("Cà phê này có giá 180,000₫ và vị chocolate.")).toBe("Cà phê này có giá 180,000₫ và vị chocolate.");
  });

  it("bounds transcript data before it is sent to the archive", () => {
    expect(redactSupportTranscript("x".repeat(5000))).toHaveLength(4000);
  });

  it("keeps only safe displayed product and localized order snapshots", () => {
    const products = getSupportTranscriptCards({ kind: "products", products: [{
      id: 321, slug: "ethiopia-private", name: "Ethiopia Yirgacheffe", origin: "Ethiopia", notes: "Jasmine",
      inStock: true, packs: [{ weightLabel: "250g", priceVnd: 180000, inStock: true }], url: "https://shop.example/?customer=1",
    }] });
    expect(JSON.stringify(products)).not.toContain("321");
    expect(JSON.stringify(products)).not.toContain("ethiopia-private");
    expect(JSON.stringify(products)).not.toContain("shop.example");
    expect(products?.products?.[0].packs?.[0]).toEqual({ weightLabel: "250g", priceVnd: 180000, inStock: true });

    const order = getSupportTranscriptCards({ kind: "order", status: "delivered", trackingCode: "VN123456789", trackingUrl: "https://track.example/VN123456789" }, { label: "Đã giao", description: "Đơn hàng đã được giao." });
    expect(order?.orderStatus).toEqual({ status: "delivered", label: "Đã giao", description: "Đơn hàng đã được giao." });
    expect(JSON.stringify(order)).not.toContain("VN123456789");
    expect(JSON.stringify(order)).not.toContain("track.example");
  });

  it("redacts representative contact data in each supported chat locale", () => {
    const examples = [
      "Email guest@example.com, mật khẩu: abc123", "Пишите guest@example.com, телефон +7 (999) 123-45-67",
      "मेरा OTP: 482901, ईमेल guest@example.com", "请联系 guest@example.com，验证码 482901",
      "이메일 guest@example.com, 인증 코드: 482901", "メール guest@example.com, 確認コード: 482901", "guest@example.com / EPIC-7K3M9X",
    ];
    for (const example of examples) {
      const redacted = redactSupportTranscript(example);
      expect(redacted).not.toContain("guest@example.com");
      expect(redacted).not.toContain("482901");
      expect(redacted).not.toContain("EPIC-7K3M9X");
    }
  });
});
