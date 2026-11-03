import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("SePay hosted checkout", () => {
  it("verifies IPN with its configured webhook key independently of checkout signing", async () => {
    vi.stubEnv("SEPAY_MERCHANT_ID", "MERCHANT_FIXTURE");
    vi.stubEnv("SEPAY_SECRET_KEY", "live-checkout-secret");
    vi.stubEnv("SEPAY_WEBHOOK_API_KEY", "ipn-authentication-secret");
    const { verifyInboundWebhook, buildIpnAuthHeaderForTesting } = await import("@/lib/sepay");
    expect(verifyInboundWebhook("ipn-authentication-secret")).toBe(true);
    expect(verifyInboundWebhook("live-checkout-secret")).toBe(false);
    expect(verifyInboundWebhook(null)).toBe(false);
    expect(buildIpnAuthHeaderForTesting()).toBe("ipn-authentication-secret");
  });

  it("retains merchant-key IPN authentication when no separate webhook key is configured", async () => {
    vi.stubEnv("SEPAY_MERCHANT_ID", "MERCHANT_FIXTURE");
    vi.stubEnv("SEPAY_SECRET_KEY", "live-checkout-secret");
    vi.stubEnv("SEPAY_WEBHOOK_API_KEY", "");
    const { verifyInboundWebhook } = await import("@/lib/sepay");
    expect(verifyInboundWebhook("live-checkout-secret")).toBe(true);
  });

  it.each([undefined, "CARD" as const])("signs fields in the order submitted to SePay (%s)", async (paymentMethod) => {
    vi.stubEnv("SEPAY_MERCHANT_ID", "MERCHANT_FIXTURE");
    vi.stubEnv("SEPAY_SECRET_KEY", "fixture-secret");
    const { buildCheckoutForm } = await import("@/lib/sepay");
    const { fields } = buildCheckoutForm({
      orderInvoiceNumber: "EPIC12345678",
      amount: 160000,
      orderDescription: "EPIC order EPIC12345678",
      customerId: "customer-fixture",
      paymentMethod,
      successUrl: "https://example.com/checkout?status=success",
      errorUrl: "https://example.com/checkout?status=error",
      cancelUrl: "https://example.com/checkout?status=cancel",
    });
    // The official SePay Node SDK signs in insertion order, which is also
    // the order Object.entries uses to create our browser's hidden inputs.
    const submitted = Object.entries(fields).filter(([key]) => key !== "signature");
    const expected = createHmac("sha256", "fixture-secret")
      .update(submitted.map(([key, value]) => `${key}=${value}`).join(","))
      .digest("base64");
    expect(fields.signature).toBe(expected);
    expect(submitted.map(([key]) => key)).toEqual([
      "order_amount", "merchant", "currency", "operation", "order_description",
      "order_invoice_number", "customer_id", ...(paymentMethod ? ["payment_method"] : []),
      "success_url", "error_url", "cancel_url",
    ]);
  });

  it.each(["false", "", undefined])("uses the sandbox when IS_PRODUCTION is %s", async (value) => {
    vi.stubEnv("IS_PRODUCTION", value);
    const { getCheckoutInitUrl } = await import("@/lib/sepay");
    expect(getCheckoutInitUrl()).toBe("https://pay-sandbox.sepay.vn/v1/checkout/init");
  });

  it("uses the live gateway when IS_PRODUCTION is true", async () => {
    vi.stubEnv("IS_PRODUCTION", "true");
    const { getCheckoutInitUrl } = await import("@/lib/sepay");
    expect(getCheckoutInitUrl()).toBe("https://pay.sepay.vn/v1/checkout/init");
  });
});
