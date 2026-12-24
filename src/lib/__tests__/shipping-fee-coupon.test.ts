import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The checkout summary has two independent server sources: the coupon quote
 * (discount / free-shipping flag) and POST /api/shipping/fee (ViettelPost).
 * A free-shipping coupon only zeroes the previewed fee if the fee route is
 * told the code — otherwise the page shows a total the order will not charge.
 */

const state = vi.hoisted(() => ({
  campaignActive: false,
  quoteCalls: [] as Array<{ code?: string }>,
  feeCalls: 0,
  feeTotal: 18480,
  coupon: {
    valid: true,
    message: null as string | null,
    items: [] as Array<{ code: string; freeShipping: boolean }>,
    discountAmount: 0,
    freeShipping: false,
  },
}));

vi.mock("@/lib/viettelpost", () => ({
  VtpApiError: class VtpApiError extends Error {},
  VtpConfigError: class VtpConfigError extends Error {},
  calculateFee: async () => {
    state.feeCalls += 1;
    return { total: state.feeTotal, breakdown: { base: 1, fuel: 1, vat: 1, total: state.feeTotal } };
  },
}));

vi.mock("@/lib/cart", () => ({
  InvalidCartError: class InvalidCartError extends Error {},
  resolveCartLines: () => [{
    bean: { id: 900, name: "Arabica" },
    variationId: 901,
    quantity: 2,
    lineTotal: 320000,
    unitWeightGrams: 250,
    unitPrice: 160000,
    grindLabel: "PHA PHIN",
    roastingLabel: "Medium",
    packLabel: "250g",
  }],
  cartSubtotal: () => 320000,
  cartWeightGrams: () => 500,
  isBulkFreeShippingEligible: () => false,
}));

vi.mock("@/lib/viettelpost-address", () => ({
  InvalidAddressError: class InvalidAddressError extends Error {},
  UnresolvableAddressError: class UnresolvableAddressError extends Error {},
  normalizeCheckoutAddress: async () => ({
    provinceName: "Ho Chi Minh",
    wardName: "Phường 1",
    streetAddress: "123 Test Street",
    vtpProvinceId: 79,
  }),
  formatDeliveryAddress: () => "123 Test Street, Phường 1, Ho Chi Minh",
}));

vi.mock("@/lib/products", () => ({
  ProductsUnavailableError: class ProductsUnavailableError extends Error {},
}));

vi.mock("@/lib/coffee-month-campaign", () => ({
  COFFEE_MONTH_COUPON_CODE: "FREESHIP",
  isCoffeeMonthCampaignActive: () => state.campaignActive,
}));

vi.mock("@/lib/coupon", () => ({
  CouponQuoteApiError: class CouponQuoteApiError extends Error {},
  CouponQuoteConfigError: class CouponQuoteConfigError extends Error {},
  quoteCoupon: async (input: { code?: string }) => {
    state.quoteCalls.push({ code: input.code });
    return state.coupon;
  },
}));

import { POST } from "@/app/api/shipping/fee/route";

function request(body: Record<string, unknown>) {
  return new Request("http://localhost/api/shipping/fee", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      newProvinceCode: "79",
      newProvinceName: "Ho Chi Minh",
      newWardCode: "26734",
      newWardName: "Phường 1",
      streetAddress: "123 Test Street",
      items: [],
      ...body,
    }),
  });
}

beforeEach(() => {
  state.campaignActive = false;
  state.quoteCalls = [];
  state.feeCalls = 0;
  state.coupon = {
    valid: true,
    message: null,
    items: [],
    discountAmount: 0,
    freeShipping: false,
  };
});

describe("POST /api/shipping/fee — free-shipping coupons", () => {
  it("zeroes the quoted fee when the typed coupon grants free shipping", async () => {
    state.coupon = {
      valid: true,
      message: null,
      items: [{ code: "freeshipforju", freeShipping: true }],
      discountAmount: 0,
      freeShipping: true,
    };

    const response = await POST(request({ couponCode: "freeshipforju" }));
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(state.quoteCalls).toEqual([{ code: "freeshipforju" }]);
    expect(state.feeCalls).toBe(0);
    expect(data).toMatchObject({
      subtotal: 320000,
      shippingFee: 0,
      vatRate: 8,
      vatBase: 320000,
      vatAmount: 25600,
      total: 345600,
    });
  });

  it("quotes the real fee when no code is typed", async () => {
    const response = await POST(request({}));
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(state.quoteCalls).toEqual([]);
    expect(state.feeCalls).toBe(1);
    expect(data).toMatchObject({
      subtotal: 320000,
      shippingFee: 18480,
      vatRate: 8,
      vatBase: 320000,
      vatAmount: 25600,
      total: 364080,
    });
  });

  it("ignores a typed coupon that does not grant free shipping", async () => {
    state.coupon = {
      valid: true,
      message: null,
      items: [{ code: "TENOFF", freeShipping: false }],
      discountAmount: 32000,
      freeShipping: false,
    };

    const response = await POST(request({ couponCode: "TENOFF" }));
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(state.feeCalls).toBe(1);
    expect(data).toMatchObject({
      subtotal: 320000,
      shippingFee: 18480,
      vatRate: 8,
      vatBase: 288000,
      vatAmount: 23040,
      total: 329520,
    });
  });

  it("still fails while the campaign is active and FREESHIP did not apply", async () => {
    state.campaignActive = true;
    state.coupon = { valid: false, message: "expired", items: [], discountAmount: 0, freeShipping: false };

    const response = await POST(request({}));

    expect(response.status).toBe(503);
  });
});
