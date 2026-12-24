import { describe, expect, it, vi, beforeEach } from "vitest";

/**
 * Integration smoke test for the customer shipping note end-to-end wiring
 * inside the two WooCommerce order-creation paths:
 *   - COD:  POST /api/checkout
 *   - SePay: POST /api/sepay/webhook (IPN)
 *
 * All external systems (WooCommerce, ViettelPost, Turnstile, coupon quote,
 * pending-order store) are mocked so this runs offline and writes nothing.
 * The real `sanitizeShippingNote()` is left in place so the sanitization
 * boundary is exercised too.
 */

const state = vi.hoisted(() => ({
  createOrderInputs: [] as Array<Record<string, unknown>>,
  orderNotes: [] as Array<{ orderId: number; note: string }>,
  afterTasks: [] as Array<() => Promise<void> | void>,
  parallelGate: false,
  parallelStarted: [] as string[],
  parallelResolvers: {} as Record<string, (value: unknown) => void>,
  pending: null as Record<string, unknown> | null,
}));

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (task: () => Promise<void> | void) => state.afterTasks.push(task),
}));

vi.mock("@/lib/turnstile", () => ({
  verifyTurnstileForRequest: async () => ({ ok: true }),
}));

vi.mock("@/lib/viettelpost", () => ({
  VtpApiError: class VtpApiError extends Error {},
  VtpConfigError: class VtpConfigError extends Error {},
  calculateFee: async () => ({ total: 30000, service: "VHT" }),
}));

vi.mock("@/lib/woocommerce", () => ({
  WooCommerceApiError: class WooCommerceApiError extends Error {},
  WooCommerceConfigError: class WooCommerceConfigError extends Error {},
  createOrder: async (input: Record<string, unknown>) => {
    state.createOrderInputs.push(input);
    return { id: 1, number: "9001", status: "processing" };
  },
  addOrderNote: async (orderId: number, note: string) => {
    state.orderNotes.push({ orderId, note });
  },
}));

vi.mock("@/lib/products", () => ({
  ProductsUnavailableError: class ProductsUnavailableError extends Error {},
}));

vi.mock("@/lib/cart", () => ({
  InvalidCartError: class InvalidCartError extends Error {},
  resolveCartLines: () => {
    const lines = [{
      bean: { id: 21, name: "Cozy Blend" },
      variationId: undefined,
      quantity: 2,
      lineTotal: 200000,
      unitWeightGrams: 250,
      unitPrice: 100000,
      grindLabel: "Nguyên hạt",
      roastingLabel: "Medium",
      packLabel: "500g",
    }];
    if (!state.parallelGate) return Promise.resolve(lines);
    state.parallelStarted.push("catalog");
    return new Promise((resolve) => { state.parallelResolvers.catalog = resolve; });
  },
  cartSubtotal: () => 200000,
  cartWeightGrams: () => 500,
  isBulkFreeShippingEligible: () => false,
  formatWeightLabel: () => "500g",
}));

vi.mock("@/lib/viettelpost-address", () => ({
  InvalidAddressError: class InvalidAddressError extends Error {},
  UnresolvableAddressError: class UnresolvableAddressError extends Error {},
  normalizeCheckoutAddress: () => {
    const address = { provinceName: "Ho Chi Minh", wardName: "Phường 1", streetAddress: "123 Test Street", vtpProvinceId: 79 };
    if (!state.parallelGate) return Promise.resolve(address);
    state.parallelStarted.push("address");
    return new Promise((resolve) => { state.parallelResolvers.address = resolve; });
  },
  formatDeliveryAddress: () => "123 Test Street, Phường 1, Ho Chi Minh",
}));

vi.mock("@/lib/coupon", () => ({
  CouponQuoteApiError: class CouponQuoteApiError extends Error {},
  CouponQuoteConfigError: class CouponQuoteConfigError extends Error {},
  quoteCoupon: async () => ({
    valid: true,
    message: null,
    items: [],
    discountAmount: 0,
    freeShipping: false,
  }),
  couponLinesFromQuote: () => [],
  feeLinesFromQuote: () => [],
}));

vi.mock("@/lib/auth", () => ({ readSessionCookie: () => {
  if (!state.parallelGate) return Promise.resolve(null);
  state.parallelStarted.push("session");
  return new Promise((resolve) => { state.parallelResolvers.session = resolve; });
} }));

vi.mock("@/lib/attribution", () => ({
  campaignAttributionMetaData: () => [],
  sanitizeCampaignAttribution: () => undefined,
}));

vi.mock("@/lib/coffee-month-campaign", () => ({
  COFFEE_MONTH_COUPON_CODE: "FREESHIP",
  isCoffeeMonthCampaignActive: () => false,
}));

vi.mock("@/lib/sepay", () => ({
  verifyInboundWebhook: () => true,
  generateSepayOrderId: () => "EPIC-SMOKE-NEW",
  getCallbackBaseUrl: () => "https://example.test",
  SepayConfigError: class extends Error {},
  buildCheckoutForm: (input: { amount: number }) => ({ action: "https://example.test", fields: { amount: String(input.amount) } }),
}));

vi.mock("@/lib/pendingOrders", () => ({
  claimPendingOrder: async () => state.pending,
  putPendingOrder: async (order: Record<string, unknown>) => { state.pending = order; },
  PENDING_ORDER_TTL_SECONDS: 900,
  PendingOrderStoreConfigError: class extends Error {},
  PendingOrderStoreApiError: class extends Error {},
  putCompletedOrder: async () => undefined,
}));

vi.mock("@/lib/google-customer-reviews", () => ({
  estimateGoogleCustomerReviewsDeliveryDate: () => "2026-10-19",
  isGoogleCustomerReviewsEmail: (value: unknown) =>
    typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()),
}));

vi.mock("@/lib/google-customer-reviews.server", () => ({
  clearGoogleCustomerReviewsCookies: () => undefined,
  setGoogleCustomerReviewsCookie: async () => undefined,
  setSepayGoogleCustomerReviewsContext: async () => undefined,
}));

import { POST as checkoutPOST } from "@/app/api/checkout/route";
import { POST as sepayCheckoutPOST } from "@/app/api/sepay/checkout/route";
import { POST as webhookPOST } from "@/app/api/sepay/webhook/route";

function jsonRequest(url: string, body: unknown): Request {
  return new Request(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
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

beforeEach(() => {
  state.createOrderInputs = [];
  state.orderNotes = [];
  state.afterTasks = [];
  state.parallelGate = false;
  state.parallelStarted = [];
  state.parallelResolvers = {};
  state.pending = null;
});

describe("COD checkout carries the shipping note as customer_note", () => {
  it("charges VAT only on goods and records business invoice details", async () => {
    const res = await checkoutPOST(jsonRequest("http://localhost/api/checkout", {
      ...baseCheckoutBody, invoiceRequested: true,
      invoiceDetails: { company: "Example", taxId: "0123456789", address: "HCMC", email: "account@example.com" },
    }));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ subtotal: 200000, shippingFee: 30000, vatAmount: 16000, total: 246000 });
    expect(state.createOrderInputs[0].feeLines).toContainEqual({ name: "VAT (8%)", total: "16000", tax_status: "none" });
    expect(state.createOrderInputs[0].metaData).toContainEqual({ key: "Mã số thuế", value: "0123456789" });
    expect(state.createOrderInputs[0].customerNote).toBeUndefined();
  });

  it("starts address, catalog, and session lookups concurrently", async () => {
    state.parallelGate = true;
    const pendingResponse = checkoutPOST(jsonRequest("http://localhost/api/checkout", baseCheckoutBody));

    await vi.waitFor(() => expect(state.parallelStarted).toHaveLength(3));
    expect(state.parallelStarted.sort()).toEqual(["address", "catalog", "session"]);

    state.parallelResolvers.address({
      provinceName: "Ho Chi Minh", wardName: "Phường 1", streetAddress: "123 Test Street", vtpProvinceId: 79,
    });
    state.parallelResolvers.catalog([{
      bean: { id: 21, name: "Cozy Blend" }, variationId: undefined, quantity: 2,
      lineTotal: 200000, unitWeightGrams: 250, unitPrice: 100000,
      grindLabel: "Nguyên hạt", roastingLabel: "Medium", packLabel: "500g",
    }]);
    state.parallelResolvers.session(null);

    const res = await pendingResponse;
    expect(res.status).toBe(200);
  });

  it("sanitizes and passes the note through to createOrder", async () => {
    const res = await checkoutPOST(
      jsonRequest("http://localhost/api/checkout", {
        ...baseCheckoutBody,
        shippingNote: "  Gọi trước khi giao\n\nngoài giờ  ",
      }),
    );
    expect(res.status).toBe(200);
    await res.json();

    expect(state.createOrderInputs).toHaveLength(1);
    const input = state.createOrderInputs[0];
    expect(input.deferInternalNote).toBe(true);
    expect(input.customerNote).toBe("Gọi trước khi giao ngoài giờ");
    expect(String(input.internalNote)).toContain("Delivery note: Gọi trước khi giao ngoài giờ.");
    expect(state.orderNotes).toHaveLength(0);
    expect(state.afterTasks).toHaveLength(1);
    expect(JSON.stringify(input.metaData)).toContain("ViettelPost — receiver province:");

    await state.afterTasks[0]();
    expect(state.orderNotes).toHaveLength(1);
    expect(state.orderNotes[0]).toEqual({ orderId: 1, note: input.internalNote });
  });

  it("omits customerNote and the internal note line when no note is sent", async () => {
    const res = await checkoutPOST(jsonRequest("http://localhost/api/checkout", baseCheckoutBody));
    expect(res.status).toBe(200);

    const input = state.createOrderInputs[0];
    expect(input.customerNote).toBeUndefined();
    expect(String(input.internalNote)).not.toContain("Delivery note:");
  });
});

describe("checkout email", () => {
  it.each([checkoutPOST, sepayCheckoutPOST])("rejects missing and invalid emails", async (post) => {
    for (const email of ["", "invalid"]) {
      const res = await post(jsonRequest("http://localhost/api/checkout", { ...baseCheckoutBody, customer: { ...baseCheckoutBody.customer, email } }));
      expect(res.status).toBe(400);
    }
  });
});

describe("SePay VAT", () => {
  it("freezes the VAT and invoice data with the gateway amount", async () => {
    const res = await sepayCheckoutPOST(jsonRequest("http://localhost/api/sepay/checkout", {
      ...baseCheckoutBody, invoiceRequested: true,
      invoiceDetails: { company: "Example", taxId: "0123456789", address: "HCMC", email: "account@example.com" },
    }));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ vatAmount: 16000, total: 246000 });
    expect(state.pending).toMatchObject({ amount: 246000, vatAmount: 16000, invoice: { taxId: "0123456789" } });
  });
});

describe("SePay IPN webhook carries the frozen shipping note as customer_note", () => {
  it("passes pending.customerNote through to createOrder", async () => {
    state.pending = {
      orderId: "EPIC-SMOKE-1",
      amount: 230000,
      subtotal: 200000,
      shippingFee: 30000,
      customerNote: "Giao giờ hành chính",
      lineItems: [],
      billing: {
        first_name: "Test Buyer",
        phone: "0900000000",
        address_1: "123 Test Street",
        address_2: "Phường 1",
        city: "Phường 1",
        state: "Ho Chi Minh",
        country: "VN",
      },
      shipping: {
        first_name: "Test Buyer",
        phone: "0900000000",
        address_1: "123 Test Street",
        address_2: "Phường 1",
        city: "Phường 1",
        state: "Ho Chi Minh",
        country: "VN",
      },
      vtp: { receiverProvinceName: "Ho Chi Minh", receiverAddress: "123 Test Street", items: [] },
      createdAt: Date.now(),
    };

    const res = await webhookPOST(
      jsonRequest("http://localhost/api/sepay/webhook", {
        notification_type: "ORDER_PAID",
        order: {
          id: "1",
          order_status: "CAPTURED",
          order_amount: "230000.00",
          order_invoice_number: "EPIC-SMOKE-1",
        },
        transaction: { transaction_id: "TX-1", transaction_date: "2026-10-06 14:00:00" },
      }),
    );
    expect(res.status).toBe(200);

    expect(state.createOrderInputs).toHaveLength(1);
    expect(state.createOrderInputs[0].customerNote).toBe("Giao giờ hành chính");
  });
});
