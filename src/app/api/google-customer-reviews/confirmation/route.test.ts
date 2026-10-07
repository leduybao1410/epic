import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { readReceipt } = vi.hoisted(() => ({ readReceipt: vi.fn() }));

vi.mock("@/lib/google-customer-reviews.server", () => ({
  GOOGLE_CUSTOMER_REVIEWS_COOKIE: "epic_gcr_confirmation",
  readGoogleCustomerReviewsReceipt: readReceipt,
}));

import { GET } from "./route";

describe("Google Customer Reviews confirmation endpoint", () => {
  beforeEach(() => readReceipt.mockReset());

  it("does not expose review data for a fabricated or unmatched order number", async () => {
    readReceipt.mockResolvedValue({
      orderNumber: "1042",
      email: "buyer@example.com",
      estimatedDeliveryDate: "2026-10-19",
      confirmedAt: "2026-10-09T17:00:00Z",
    });

    const response = await GET(new NextRequest("https://epicroastery.coffee/api/google-customer-reviews/confirmation?orderNumber=1043"));
    expect(response.status).toBe(404);
    expect(await response.json()).toHaveProperty("error");
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("returns only the Google payload for the matching signed order", async () => {
    readReceipt.mockResolvedValue({
      orderNumber: "1042",
      email: "buyer@example.com",
      estimatedDeliveryDate: "2026-10-19",
      confirmedAt: "2026-10-09T17:00:00Z",
    });

    const response = await GET(new NextRequest("https://epicroastery.coffee/api/google-customer-reviews/confirmation?orderNumber=1042"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      merchant_id: 5869850579,
      order_id: "1042",
      email: "buyer@example.com",
      delivery_country: "VN",
      estimated_delivery_date: "2026-10-19",
    });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});
