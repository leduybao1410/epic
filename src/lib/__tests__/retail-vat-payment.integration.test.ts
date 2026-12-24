import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const state = vi.hoisted(() => ({
  createOrderInputs: [] as Array<Record<string, unknown>>,
  completedWrites: [] as Array<{ orderId: string; result: Record<string, unknown> }>,
  failCompletedWrites: 0,
  pendingOrders: {} as Record<string, Record<string, unknown>>,
  pendingWrites: [] as Array<Record<string, unknown>>,
  forms: [] as Array<{ amount: number; orderId: string }>,
  generatedIds: [] as string[],
  coupon: {
    valid: true,
    message: null as string | null,
    items: [] as Array<{ code: string; discountAmount: number; freeShipping: boolean }>,
    discountAmount: 0,
    freeShipping: false,
  },
  verifyInboundWebhook: vi.fn((key: string | null) => key === "valid-key"),
  beforeCutoff: new Date("2026-12-31T23:59:59.999+07:00"),
  atCutoff: new Date("2027-01-01T00:00:00.000+07:00"),
}));

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (task: () => Promise<void> | void) => { void task(); },
}));

vi.mock("@/lib/turnstile", () => ({
  verifyTurnstileForRequest: async () => ({ ok: true }),
}));

vi.mock("@/lib/viettelpost", () => ({
  VtpApiError: class VtpApiError extends Error {},
  VtpConfigError: class VtpConfigError extends Error {},
  calculateFee: async () => ({ total: 30000, service: "VHT", breakdown: { base: 20000, fuel: 0, vat: 0, total: 30000 } }),
}));

vi.mock("@/lib/woocommerce", () => ({
  WooCommerceApiError: class WooCommerceApiError extends Error {},
  WooCommerceConfigError: class WooCommerceConfigError extends Error {},
  createOrder: async (input: Record<string, unknown>) => {
    state.createOrderInputs.push(input);
    return { id: 100 + state.createOrderInputs.length, number: String(9000 + state.createOrderInputs.length), status: "processing" };
  },
  addOrderNote: async () => undefined,
}));

vi.mock("@/lib/products", () => ({
  ProductsUnavailableError: class ProductsUnavailableError extends Error {},
}));

vi.mock("@/lib/cart", () => ({
  InvalidCartError: class InvalidCartError extends Error {},
  resolveCartLines: async () => [{
    bean: { id: 21, name: "Cozy Blend" },
    variationId: undefined,
    quantity: 2,
    lineTotal: 200000,
    unitWeightGrams: 250,
    unitPrice: 100000,
    grindLabel: "Nguyên hạt",
    roastingLabel: "Medium",
    packLabel: "500g",
  }],
  cartSubtotal: () => 200000,
  cartWeightGrams: () => 500,
  isBulkFreeShippingEligible: () => false,
  formatWeightLabel: () => "500g",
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

vi.mock("@/lib/coupon", () => ({
  CouponQuoteApiError: class CouponQuoteApiError extends Error {},
  CouponQuoteConfigError: class CouponQuoteConfigError extends Error {},
  quoteCoupon: async () => state.coupon,
  couponLinesFromQuote: (quote: { items: Array<{ code: string }> }) => quote.items.map((item) => ({ code: item.code })),
  feeLinesFromQuote: () => [],
}));

vi.mock("@/lib/auth", () => ({ readSessionCookie: async () => null }));

vi.mock("@/lib/attribution", () => ({
  campaignAttributionMetaData: () => [],
  sanitizeCampaignAttribution: () => undefined,
}));

vi.mock("@/lib/promotion", () => ({
  promotionMetaData: () => [],
  sanitizePromotionExposure: () => undefined,
}));

vi.mock("@/lib/coffee-month-campaign", () => ({
  COFFEE_MONTH_COUPON_CODE: "FREESHIP",
  COFFEE_MONTH_ENDS_AT: Date.parse("2026-11-01T00:00:00+07:00"),
  isCoffeeMonthCampaignActive: () => false,
}));

vi.mock("@/lib/sepay", () => ({
  verifyInboundWebhook: (key: string | null) => state.verifyInboundWebhook(key),
  generateSepayOrderId: () => state.generatedIds.shift() ?? "EPIC-NEW-ID",
  getCallbackBaseUrl: () => "https://example.test",
  SepayConfigError: class SepayConfigError extends Error {},
  buildCheckoutForm: (input: { amount: number; orderInvoiceNumber: string }) => {
    state.forms.push({ amount: input.amount, orderId: input.orderInvoiceNumber });
    return { action: "https://example.test/pay", fields: { amount: String(input.amount), order_invoice_number: input.orderInvoiceNumber } };
  },
}));

vi.mock("@/lib/pendingOrders", () => ({
  PENDING_ORDER_TTL_SECONDS: 900,
  PENDING_ORDER_RETENTION_SECONDS: 48 * 60 * 60,
  PendingOrderStoreConfigError: class PendingOrderStoreConfigError extends Error {},
  PendingOrderStoreApiError: class PendingOrderStoreApiError extends Error {},
  putPendingOrder: async (order: Record<string, unknown>) => {
    state.pendingWrites.push(order);
    state.pendingOrders[String(order.orderId)] = order;
  },
  peekPendingOrder: async (orderId: string) => state.pendingOrders[orderId] ?? null,
  claimPendingOrder: async (orderId: string) => {
    const found = state.pendingOrders[orderId] ?? null;
    if (found) delete state.pendingOrders[orderId];
    return found;
  },
  putCompletedOrder: async (orderId: string, result: Record<string, unknown>) => {
    if (state.failCompletedWrites > 0) {
      state.failCompletedWrites -= 1;
      throw new Error("transient completed-store failure");
    }
    state.completedWrites.push({ orderId, result });
  },
  getCompletedOrder: async () => null,
}));

vi.mock("@/lib/google-customer-reviews", () => ({
  estimateGoogleCustomerReviewsDeliveryDate: () => "2026-10-19",
  isGoogleCustomerReviewsEmail: () => false,
}));

vi.mock("@/lib/google-customer-reviews.server", () => ({
  clearGoogleCustomerReviewsCookies: () => undefined,
  setGoogleCustomerReviewsCookie: async () => undefined,
  setSepayGoogleCustomerReviewsContext: async () => undefined,
  readSepayGoogleCustomerReviewsContext: async () => null,
  SEPAY_GCR_CONTEXT_COOKIE: "epic_gcr_sepay_context",
}));

import { POST as shippingPOST } from "@/app/api/shipping/fee/route";
import { POST as checkoutPOST } from "@/app/api/checkout/route";
import { POST as sepayCheckoutPOST } from "@/app/api/sepay/checkout/route";
import { POST as webhookPOST } from "@/app/api/sepay/webhook/route";
import { GET as sepayStatusGET } from "@/app/api/sepay/status/route";

function jsonRequest(url: string, body: unknown, headers: Record<string, string> = {}): Request {
  return new Request(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

const baseCheckoutBody = {
  customer: { name: "Test Buyer", phone: "0900000000", email: "test@example.com" },
  address: {
    streetAddress: "123 Test Street",
    newProvinceCode: "79",
    newProvinceName: "Ho Chi Minh",
    newWardCode: "26734",
    newWardName: "Phường 1",
  },
  items: [{ slug: "cozy-blend", quantity: 2 }],
  turnstileToken: "dummy",
};

const basePending = {
  orderId: "EPIC-OLD8",
  amount: 246000,
  vatRate: 8,
  vatBase: 200000,
  vatAmount: 16000,
  subtotal: 200000,
  shippingFee: 30000,
  lineItems: [],
  billing: { first_name: "Test Buyer", phone: "0900000000", email: "test@example.com", address_1: "123", address_2: "P1", city: "P1", state: "HCM", country: "VN" },
  shipping: { first_name: "Test Buyer", phone: "0900000000", address_1: "123", address_2: "P1", city: "P1", state: "HCM", country: "VN" },
  vtp: { receiverProvinceName: "HCM", receiverAddress: "123", items: [] },
  locale: "vi",
  createdAt: Date.now(),
};

function ipn(orderId: string, amount: number, transactionDate?: string, ref = "TX-REF-1") {
  return jsonRequest("http://localhost/api/sepay/webhook", {
    notification_type: "ORDER_PAID",
    order: {
      id: "1",
      order_status: "CAPTURED",
      order_amount: `${amount}.00`,
      order_invoice_number: orderId,
    },
    transaction: {
      transaction_id: ref,
      ...(transactionDate === undefined ? {} : { transaction_date: transactionDate }),
    },
  }, { "x-secret-key": "valid-key" });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(state.beforeCutoff);
  state.createOrderInputs = [];
  state.completedWrites = [];
  state.failCompletedWrites = 0;
  state.pendingOrders = {};
  state.pendingWrites = [];
  state.forms = [];
  state.generatedIds = [];
  state.coupon = { valid: true, message: null, items: [], discountAmount: 0, freeShipping: false };
  state.verifyInboundWebhook.mockClear();
  state.verifyInboundWebhook.mockImplementation((key: string | null) => key === "valid-key");
});

afterEach(() => {
  vi.useRealTimers();
});

describe("VAT quote boundary and stale checkout", () => {
  it("returns authoritative 8% then 10% VAT through the shipping quote on discounted goods", async () => {
    state.coupon = {
      valid: true,
      message: null,
      items: [{ code: "TENOFF", discountAmount: 50000, freeShipping: false }],
      discountAmount: 50000,
      freeShipping: false,
    };
    const before = await shippingPOST(jsonRequest("http://localhost/api/shipping/fee", {
      newProvinceCode: "79", newProvinceName: "Ho Chi Minh", newWardCode: "26734", newWardName: "Phường 1",
      streetAddress: "123 Test Street", items: [], couponCode: "TENOFF",
    }));
    expect(before.status).toBe(200);
    expect(await before.json()).toMatchObject({
      subtotal: 200000,
      discountAmount: 50000,
      shippingFee: 30000,
      vatRate: 8,
      vatBase: 150000,
      vatAmount: 12000,
      total: 192000,
    });

    vi.setSystemTime(state.atCutoff);
    const after = await shippingPOST(jsonRequest("http://localhost/api/shipping/fee", {
      newProvinceCode: "79", newProvinceName: "Ho Chi Minh", newWardCode: "26734", newWardName: "Phường 1",
      streetAddress: "123 Test Street", items: [], couponCode: "TENOFF",
    }));
    expect(after.status).toBe(200);
    expect(await after.json()).toMatchObject({
      subtotal: 200000,
      discountAmount: 50000,
      shippingFee: 30000,
      vatRate: 10,
      vatBase: 150000,
      vatAmount: 15000,
      total: 195000,
    });
  });

  it("persists actual rate/base/amount and dynamic fee name before and after cutoff", async () => {
    const before = await checkoutPOST(jsonRequest("http://localhost/api/checkout", { ...baseCheckoutBody, vatRate: 8 }));
    expect(before.status).toBe(200);
    expect(await before.json()).toMatchObject({ vatRate: 8, vatBase: 200000, vatAmount: 16000, total: 246000 });
    expect(state.createOrderInputs[0].feeLines).toContainEqual({ name: "VAT (8%)", total: "16000", tax_status: "none" });
    expect(state.createOrderInputs[0].metaData).toContainEqual({ key: "_epic_vat_rate", value: "8" });
    expect(state.createOrderInputs[0].metaData).toContainEqual({ key: "_epic_vat_base", value: "200000" });
    expect(state.createOrderInputs[0].metaData).toContainEqual({ key: "_epic_vat_amount", value: "16000" });

    vi.setSystemTime(state.atCutoff);
    const after = await checkoutPOST(jsonRequest("http://localhost/api/checkout", { ...baseCheckoutBody, vatRate: 10 }));
    expect(after.status).toBe(200);
    expect(await after.json()).toMatchObject({ vatRate: 10, vatBase: 200000, vatAmount: 20000, total: 250000 });
    expect(state.createOrderInputs[1].feeLines).toContainEqual({ name: "VAT (10%)", total: "20000", tax_status: "none" });
    expect(state.createOrderInputs[1].metaData).toContainEqual({ key: "_epic_vat_rate", value: "10" });
  });

  it("returns 409 for a stale 8% COD/SePay checkout at the cutoff without creating an order or pending record", async () => {
    vi.setSystemTime(state.atCutoff);
    for (const post of [checkoutPOST, sepayCheckoutPOST]) {
      const res = await post(jsonRequest("http://localhost/api/checkout", { ...baseCheckoutBody, vatRate: 8 }));
      expect(res.status).toBe(409);
      const body = await res.json();
      expect(body).toMatchObject({
        code: "VAT_RATE_CHANGED",
        stale: true,
        quotedVatRate: 8,
        currentVatRate: 10,
        vatRate: 10,
        vatAmount: 20000,
        total: 250000,
      });
    }
    expect(state.createOrderInputs).toHaveLength(0);
    expect(state.pendingWrites).toHaveLength(0);
    expect(state.forms).toHaveLength(0);
  });

  it("does not reissue a signed payment from an old order id; expired VAT returns to normal checkout", async () => {
    vi.setSystemTime(state.atCutoff);
    state.pendingOrders["EPIC-OLD8"] = { ...basePending };

    const res = await sepayStatusGET(new NextRequest("https://epicroastery.coffee/api/sepay/status?orderId=EPIC-OLD8"));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      status: "expired",
      reason: "vat_rate_changed",
      vatRate: 10,
      requiresRefresh: true,
    });
    expect(state.pendingWrites).toHaveLength(0);
    expect(state.forms).toHaveLength(0);
  });

  it("stores vatRate/base/amount in SePay pending and returns 10% when confirmed", async () => {
    vi.setSystemTime(state.atCutoff);
    state.generatedIds = ["EPIC-TEN"];
    const res = await sepayCheckoutPOST(jsonRequest("http://localhost/api/sepay/checkout", { ...baseCheckoutBody, vatRate: 10 }));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      orderId: "EPIC-TEN",
      vatRate: 10,
      vatBase: 200000,
      vatAmount: 20000,
      total: 250000,
    });
    expect(state.pendingWrites[0]).toMatchObject({
      orderId: "EPIC-TEN",
      amount: 250000,
      vatRate: 10,
      vatBase: 200000,
      vatAmount: 20000,
      locale: "en",
    });
  });
});

describe("SePay VAT cutoff IPN reconciliation", () => {
  it("fulfills a pre-cutoff payment whose IPN arrives after cutoff once, at the frozen old 8% price", async () => {
    vi.setSystemTime(state.atCutoff);
    state.pendingOrders["EPIC-OLD8"] = { ...basePending };

    const first = await webhookPOST(ipn("EPIC-OLD8", 246000, "2026-12-31 23:59:59", "TX-EARLY"));
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ success: true });
    expect(state.createOrderInputs).toHaveLength(1);
    expect(state.createOrderInputs[0].feeLines).toContainEqual({ name: "VAT (8%)", total: "16000", tax_status: "none" });
    expect(state.createOrderInputs[0].metaData).toContainEqual({ key: "_epic_vat_rate", value: "8" });
    expect(state.createOrderInputs[0].metaData).toContainEqual({ key: "_epic_vat_base", value: "200000" });
    expect(state.completedWrites).toHaveLength(1);
    expect(state.completedWrites[0].result).toMatchObject({
      status: "paid",
      vatRate: 8,
      vatBase: 200000,
      vatAmount: 16000,
      total: 246000,
    });

    // Duplicate IPN: pending was atomically claimed, so no second order.
    const duplicate = await webhookPOST(ipn("EPIC-OLD8", 246000, "2026-12-31 23:59:59", "TX-EARLY"));
    expect(duplicate.status).toBe(200);
    expect(state.createOrderInputs).toHaveLength(1);
    expect(state.completedWrites).toHaveLength(1);
  });

  it("records a cross-cutoff legacy 8% payment for accounting without creating an order or repricing", async () => {
    vi.setSystemTime(state.atCutoff);
    state.pendingOrders["EPIC-OLD8"] = { ...basePending };

    const res = await webhookPOST(ipn("EPIC-OLD8", 246000, "2027-01-01 00:00:00", "TX-LATE"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true });
    expect(state.createOrderInputs).toHaveLength(0);
    expect(state.completedWrites).toHaveLength(1);
    expect(state.completedWrites[0].result).toMatchObject({
      status: "paid_needs_review",
      reasonCode: "vat_payment_after_cutoff",
      paymentRef: "TX-LATE",
      transactionDate: "2027-01-01 00:00:00",
      amount: 246000,
      vatRate: 8,
      vatBase: 200000,
      needsAccountingReview: true,
    });

    const duplicate = await webhookPOST(ipn("EPIC-OLD8", 246000, "2027-01-01 00:00:00", "TX-LATE"));
    expect(duplicate.status).toBe(200);
    expect(state.createOrderInputs).toHaveLength(0);
    expect(state.completedWrites).toHaveLength(1);
  });

  it("recovers a transient paid-needs-review durable write failure after claim so a retried IPN succeeds", async () => {
    vi.setSystemTime(state.atCutoff);
    state.pendingOrders["EPIC-RETRY"] = { ...basePending, orderId: "EPIC-RETRY" };
    // Both in-request attempts fail, forcing pending restoration for SePay's IPN retry.
    state.failCompletedWrites = 2;

    const first = await webhookPOST(ipn("EPIC-RETRY", 246000, "2027-01-01 00:00:00", "TX-RETRY"));
    expect(first.status).toBe(503);
    expect(await first.json()).toMatchObject({ success: false, error: "COMPLETED_STORE_WRITE_FAILED" });
    expect(state.completedWrites).toHaveLength(0);
    expect(state.pendingOrders["EPIC-RETRY"]).toMatchObject({
      orderId: "EPIC-RETRY",
      amount: 246000,
      vatRate: 8,
    });
    expect(state.createOrderInputs).toHaveLength(0);

    const retry = await webhookPOST(ipn("EPIC-RETRY", 246000, "2027-01-01 00:00:00", "TX-RETRY"));
    expect(retry.status).toBe(200);
    expect(await retry.json()).toEqual({ success: true });
    expect(state.completedWrites).toHaveLength(1);
    expect(state.completedWrites[0].result).toMatchObject({
      status: "paid_needs_review",
      reasonCode: "vat_payment_after_cutoff",
      paymentRef: "TX-RETRY",
      amount: 246000,
      vatRate: 8,
    });
    expect(state.createOrderInputs).toHaveLength(0);
  });

  it("recovers a single transient durable write failure within the same IPN delivery", async () => {
    vi.setSystemTime(state.atCutoff);
    state.pendingOrders["EPIC-ONCE"] = { ...basePending, orderId: "EPIC-ONCE" };
    state.failCompletedWrites = 1;

    const res = await webhookPOST(ipn("EPIC-ONCE", 246000, "2027-01-01 00:00:00", "TX-ONCE"));
    expect(res.status).toBe(200);
    expect(state.completedWrites).toHaveLength(1);
    expect(state.completedWrites[0].result).toMatchObject({
      status: "paid_needs_review",
      paymentRef: "TX-ONCE",
    });
    expect(state.createOrderInputs).toHaveLength(0);
  });

  it("prioritizes VAT paid-needs-review over an unrelated FREESHIP campaign failure", async () => {
    vi.setSystemTime(state.atCutoff);
    state.pendingOrders["EPIC-BOTH"] = {
      ...basePending,
      orderId: "EPIC-BOTH",
      coupon: {
        couponLines: [{ code: "FREESHIP" }],
        feeLines: [],
        discountAmount: 30000,
        codes: ["FREESHIP"],
      },
    };

    const res = await webhookPOST(ipn("EPIC-BOTH", 246000, "2027-01-01 00:00:00", "TX-BOTH"));
    expect(res.status).toBe(200);
    expect(state.completedWrites).toHaveLength(1);
    expect(state.completedWrites[0].result).toMatchObject({
      status: "paid_needs_review",
      reasonCode: "vat_payment_after_cutoff",
      paymentRef: "TX-BOTH",
      amount: 246000,
      vatRate: 8,
    });
    expect(state.completedWrites[0].result).not.toMatchObject({
      status: "failed",
      reasonCode: "campaign_payment_after_cutoff",
    });
    expect(state.createOrderInputs).toHaveLength(0);
  });

  it("flags a missing transaction_date after cutoff as paid-needs-review, without auto repricing or duplicate", async () => {
    vi.setSystemTime(state.atCutoff);
    state.pendingOrders["EPIC-OLD8"] = { ...basePending };

    const res = await webhookPOST(ipn("EPIC-OLD8", 246000, undefined, "TX-NODATE"));
    expect(res.status).toBe(200);
    expect(state.createOrderInputs).toHaveLength(0);
    expect(state.completedWrites).toHaveLength(1);
    expect(state.completedWrites[0].result).toMatchObject({
      status: "paid_needs_review",
      reasonCode: "vat_payment_time_unverifiable",
      paymentRef: "TX-NODATE",
      transactionDate: null,
      amount: 246000,
      vatRate: 8,
      needsAccountingReview: true,
    });
  });

  it("still requires a valid IPN secret and exact frozen amount", async () => {
    vi.setSystemTime(state.atCutoff);
    state.pendingOrders["EPIC-OLD8"] = { ...basePending };
    const unauthorized = await webhookPOST(jsonRequest("http://localhost/api/sepay/webhook", {
      notification_type: "ORDER_PAID",
      order: { order_status: "CAPTURED", order_amount: "246000", order_invoice_number: "EPIC-OLD8" },
      transaction: { transaction_id: "TX-BAD", transaction_date: "2026-12-31 23:00:00" },
    }, { "x-secret-key": "wrong-key" }));
    expect(unauthorized.status).toBe(401);
    expect(state.createOrderInputs).toHaveLength(0);

    state.pendingOrders["EPIC-OLD8"] = { ...basePending };
    const mismatch = await webhookPOST(ipn("EPIC-OLD8", 250000, "2026-12-31 23:00:00", "TX-AMT"));
    expect(mismatch.status).toBe(400);
    expect(state.createOrderInputs).toHaveLength(0);
    expect(state.completedWrites[0].result).toMatchObject({ status: "failed" });
  });

  it("processes a normal 10% payment after cutoff with 10% fee metadata", async () => {
    vi.setSystemTime(state.atCutoff);
    state.pendingOrders["EPIC-NEW10"] = {
      ...basePending,
      orderId: "EPIC-NEW10",
      amount: 250000,
      vatRate: 10,
      vatBase: 200000,
      vatAmount: 20000,
    };
    const res = await webhookPOST(ipn("EPIC-NEW10", 250000, "2027-01-01 00:10:00", "TX-10"));
    expect(res.status).toBe(200);
    expect(state.createOrderInputs).toHaveLength(1);
    expect(state.createOrderInputs[0].feeLines).toContainEqual({ name: "VAT (10%)", total: "20000", tax_status: "none" });
    expect(state.createOrderInputs[0].metaData).toContainEqual({ key: "_epic_vat_rate", value: "10" });
    expect(state.createOrderInputs[0].metaData).toContainEqual({ key: "_epic_vat_base", value: "200000" });
    expect(state.completedWrites[0].result).toMatchObject({ status: "paid", vatRate: 10, vatAmount: 20000, total: 250000 });
  });
});

describe("SePay VAT status", () => {
  it("treats an unpaid 8% pending quote as expired at cutoff, while 10% stays pending", async () => {
    vi.setSystemTime(state.atCutoff);
    state.pendingOrders["EPIC-OLD8"] = { ...basePending };
    state.pendingOrders["EPIC-NEW10"] = {
      ...basePending,
      orderId: "EPIC-NEW10",
      amount: 250000,
      vatRate: 10,
      vatBase: 200000,
      vatAmount: 20000,
    };
    const oldRes = await sepayStatusGET(new NextRequest("https://epicroastery.coffee/api/sepay/status?orderId=EPIC-OLD8"));
    expect(oldRes.status).toBe(200);
    expect(await oldRes.json()).toMatchObject({
      status: "expired",
      reason: "vat_rate_changed",
      vatRate: 10,
      requiresRefresh: true,
    });
    const newRes = await sepayStatusGET(new NextRequest("https://epicroastery.coffee/api/sepay/status?orderId=EPIC-NEW10"));
    expect(await newRes.json()).toEqual({ status: "pending" });
  });
});
