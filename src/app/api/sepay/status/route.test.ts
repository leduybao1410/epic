import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const {
  getCompletedOrder,
  peekPendingOrder,
  readSepayContext,
  setReceipt,
  clearCookies,
  estimateDate,
} = vi.hoisted(() => ({
  getCompletedOrder: vi.fn(),
  peekPendingOrder: vi.fn(),
  readSepayContext: vi.fn(),
  setReceipt: vi.fn(),
  clearCookies: vi.fn(),
  estimateDate: vi.fn(() => "2026-10-19"),
}));

vi.mock("@/lib/pendingOrders", () => ({
  getCompletedOrder,
  peekPendingOrder,
}));
vi.mock("@/lib/google-customer-reviews", () => ({
  estimateGoogleCustomerReviewsDeliveryDate: estimateDate,
  isGoogleCustomerReviewsEmail: (value: unknown) =>
    typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()),
}));
vi.mock("@/lib/google-customer-reviews.server", () => ({
  clearGoogleCustomerReviewsCookies: clearCookies,
  readSepayGoogleCustomerReviewsContext: readSepayContext,
  SEPAY_GCR_CONTEXT_COOKIE: "epic_gcr_sepay_context",
  setGoogleCustomerReviewsCookie: setReceipt,
}));

import { GET } from "./route";

describe("SePay status Google Customer Reviews eligibility", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    peekPendingOrder.mockResolvedValue(null);
  });

  it("keeps a pending payment ineligible", async () => {
    getCompletedOrder.mockResolvedValue(null);
    peekPendingOrder.mockResolvedValue({ orderId: "sep-1", status: "pending" });

    const response = await GET(new NextRequest("https://epicroastery.coffee/api/sepay/status?orderId=sep-1"));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "pending" });
    expect(setReceipt).not.toHaveBeenCalled();
  });

  it("creates a review credential only after paid order creation with the matching email context", async () => {
    getCompletedOrder.mockResolvedValue({
      status: "paid",
      orderId: "sep-1",
      orderNumber: "1042",
      confirmedAt: "2026-10-09T17:00:00Z",
    });
    readSepayContext.mockResolvedValue({ orderId: "sep-1", email: "buyer@example.com" });

    const response = await GET(new NextRequest("https://epicroastery.coffee/api/sepay/status?orderId=sep-1", {
      headers: { cookie: "epic_gcr_sepay_context=signed" },
    }));

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: "paid", orderNumber: "1042" });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(setReceipt).toHaveBeenCalledWith(response, {
      orderNumber: "1042",
      email: "buyer@example.com",
      estimatedDeliveryDate: "2026-10-19",
      confirmedAt: "2026-10-09T17:00:00Z",
    });
    expect(estimateDate).toHaveBeenCalledWith(new Date("2026-10-09T17:00:00Z"));
  });

  it("clears review credentials for failed payments and missing or mismatched email context", async () => {
    getCompletedOrder.mockResolvedValue({ status: "failed", orderId: "sep-1" });
    let response = await GET(new NextRequest("https://epicroastery.coffee/api/sepay/status?orderId=sep-1"));
    expect(clearCookies).toHaveBeenCalledWith(response);
    expect(setReceipt).not.toHaveBeenCalled();

    vi.clearAllMocks();
    getCompletedOrder.mockResolvedValue({
      status: "paid",
      orderId: "sep-1",
      orderNumber: "1042",
      confirmedAt: "2026-10-09T17:00:00Z",
    });
    readSepayContext.mockResolvedValue(null);
    response = await GET(new NextRequest("https://epicroastery.coffee/api/sepay/status?orderId=sep-1"));
    expect(clearCookies).toHaveBeenCalledWith(response);
    expect(setReceipt).not.toHaveBeenCalled();
  });

  it("does not issue a review credential for a missing or invalid email", async () => {
    getCompletedOrder.mockResolvedValue({
      status: "paid",
      orderId: "sep-1",
      orderNumber: "1042",
      confirmedAt: "2026-10-09T17:00:00Z",
    });
    readSepayContext.mockResolvedValue({ orderId: "sep-1", email: "not-an-email" });

    const response = await GET(new NextRequest("https://epicroastery.coffee/api/sepay/status?orderId=sep-1"));

    expect(clearCookies).toHaveBeenCalledWith(response);
    expect(setReceipt).not.toHaveBeenCalled();
  });
});
