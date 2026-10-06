import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const COUPON_QUOTE = {
  valid: true,
  message: null,
  items: [{
    code: "FREESHIP",
    discountType: null,
    nativeDiscountAmount: 0,
    bxgyDiscountAmount: 0,
    discountAmount: 0,
    freeShipping: true,
    autoApplied: false,
  }],
  discountAmount: 0,
  freeShipping: true,
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("FREESHIP quote integration", () => {
  it("sends and marks FREESHIP as auto-applied during the campaign", async () => {
    vi.stubEnv("WC_URL", "https://shop.example");
    vi.stubEnv("EPIC_COUPON_SHARED_SECRET", "test-secret");
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-06T20:00:00+07:00"));
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(COUPON_QUOTE), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const { quoteCoupon } = await import("@/lib/coupon");
    const quote = await quoteCoupon({
      items: [{ product_id: 21, quantity: 1, unit_price: 105_000 }],
    });

    const request = fetchMock.mock.calls[0][1] as RequestInit;
    expect(JSON.parse(String(request.body)).code).toBe("FREESHIP");
    expect(quote.items).toHaveLength(1);
    expect(quote.items[0]).toMatchObject({ code: "FREESHIP", autoApplied: true, freeShipping: true });
    expect(quote.discountAmount).toBe(0);
  });

  it("filters a stale auto-apply result after the campaign cutoff", async () => {
    vi.stubEnv("WC_URL", "https://shop.example");
    vi.stubEnv("EPIC_COUPON_SHARED_SECRET", "test-secret");
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-01T00:00:00+07:00"));
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      new Response(JSON.stringify(COUPON_QUOTE), { status: 200 }),
    ));

    const { quoteCoupon } = await import("@/lib/coupon");
    const quote = await quoteCoupon({
      items: [{ product_id: 21, quantity: 1, unit_price: 105_000 }],
    });

    expect(quote.items).toEqual([]);
    expect(quote.freeShipping).toBe(false);
    expect(quote.discountAmount).toBe(0);
  });
});
