import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { SITE_URL } from "@/lib/seo";

/**
 * Server-side helpers for SePay's hosted "Payment Gateway" product
 * (developer.sepay.vn/vi/cong-thanh-toan — the redirect flow where the
 * customer pays on SePay's hosted page, supporting VietQR / NAPAS QR /
 * Visa-Mastercard-JCB) — NOT SePay's separate bank-sync "Webhooks" product
 * (the one that watches a linked bank account and POSTs when a matching
 * transfer lands). This site switched to the gateway so it can offer cards
 * and NAPAS alongside bank transfer without owning a checkout page for each.
 *
 * Integration model (matches SePay's docs + official Node/PHP SDKs):
 *  1. The server builds a hidden-field HTML form signed with HMAC-SHA256 and
 *     the merchant secret key (see `buildCheckoutForm` below). The signature
 *     is what authenticates the request — no API call, no token, nothing that
 *     can be "down" before the customer even reaches SePay.
 *  2. The browser submits that form to `pay.sepay.vn/v1/checkout/init`
 *     (sandbox: `pay-sandbox.sepay.vn`), SePay validates the signature and
 *     redirects to its hosted payment page.
 *  3. When payment completes SePay POSTs an IPN to our configured endpoint —
 *     verified with the configured IPN key via the `X-Secret-Key` header
 *     (`verifyInboundWebhook` below). This IPN is the ONLY thing that ever
 *     confirms payment; the browser redirect back to `success_url` is never
 *     trusted (customer can close the tab first).
 *
 * IMPORTANT — verify against your own dashboard before going live: SePay's
 * docs are split across several pages (developer.sepay.vn/vi/cong-thanh-toan/*)
 * and the exact signed-field order in `buildCheckoutForm` matters absolutely —
 * reorder it and SePay rejects every checkout with a signature error.
 */

const SEPAY_MERCHANT_ID = process.env.SEPAY_MERCHANT_ID;
const SEPAY_SECRET_KEY = process.env.SEPAY_SECRET_KEY;
// Defaults to SITE_URL when unset — set it to your tunnel/local URL when
// testing the sandbox flow against a local dev server.
const SEPAY_CALLBACK_BASE_URL = process.env.SEPAY_CALLBACK_BASE_URL;

export class SepayConfigError extends Error {}

export function requireGatewayConfig() {
  if (!SEPAY_MERCHANT_ID || !SEPAY_SECRET_KEY) {
    throw new SepayConfigError(
      "SEPAY_MERCHANT_ID and SEPAY_SECRET_KEY must be set (see .env.example) — copy them from my.sepay.vn → Cổng thanh toán → Thông tin tích hợp (Sandbox tab for the sandbox credentials).",
    );
  }
  return { merchantId: SEPAY_MERCHANT_ID, secretKey: SEPAY_SECRET_KEY };
}

/**
 * The form action for the hosted checkout — the browser POSTs the signed
 * form here and SePay redirects to its payment page. Selected by
 * `IS_PRODUCTION`, so a sandbox checkout never touches the live SePay
 * gateway.
 */
export function getCheckoutInitUrl(): string {
  return process.env.IS_PRODUCTION === "true"
    ? "https://pay.sepay.vn/v1/checkout/init"
    : "https://pay-sandbox.sepay.vn/v1/checkout/init";
}

/**
 * Public base URL for the success/error/cancel callback URLs baked into the
 * checkout form. Defaults to the production domain (SITE_URL); override with
 * SEPAY_CALLBACK_BASE_URL when testing locally (e.g. an ngrok tunnel) so the
 * browser is sent back to a URL that actually resolves.
 */
export function getCallbackBaseUrl(): string {
  return (SEPAY_CALLBACK_BASE_URL || SITE_URL).replace(/\/$/, "");
}

/**
 * Generates a short correlation id used as the gateway's
 * `order_invoice_number` (SePay requires it unique — it's what the IPN sends
 * back so the webhook can look the pending order straight up) and as the key
 * for our own pending-order store.
 */
export function generateSepayOrderId(): string {
  // Date.now() mod 1e8 gives 8 digits, zero-padded so the length is always
  // exactly 8; collisions only matter within the ~15 min pending-order TTL,
  // and two orders would need to land in the exact same millisecond modulo
  // 1e8 to collide.
  const digits = (Date.now() % 100_000_000).toString().padStart(8, "0");
  return `EPIC${digits}`;
}

/**
 * The fields SePay's signature is computed over, in exactly this order —
 * from the "Xác thực chữ ký" section of their docs. Only PRESENT fields are
 * signed (so omitting `payment_method` to let the customer choose on SePay's
 * page is fine); the joined string is `field1=value1,field2=value2,...` and
 * the signature is `base64(hmac_sha256(joined, secretKey, raw))`. Keep this
 * list in sync with SePay's docs if they ever change it.
 */
const SIGNED_FIELDS = [
  "order_amount",
  "merchant",
  "currency",
  "operation",
  "order_description",
  "order_invoice_number",
  "customer_id",
  "payment_method",
  "success_url",
  "error_url",
  "cancel_url",
] as const;

function buildSignature(fields: Record<string, string>, secretKey: string): string {
  const signed: string[] = [];
  for (const field of SIGNED_FIELDS) {
    const value = fields[field];
    if (value === undefined) continue;
    signed.push(`${field}=${value}`);
  }
  return createHmac("sha256", secretKey).update(signed.join(",")).digest("base64");
}

export type BuildCheckoutFormInput = {
  /** From `generateSepayOrderId()` — echoed back on the IPN as `order.order_invoice_number`. */
  orderInvoiceNumber: string;
  /** VND, integer. */
  amount: number;
  /** Human-readable order description shown on SePay's payment page. */
  orderDescription: string;
  successUrl: string;
  errorUrl: string;
  cancelUrl: string;
  /**
   * Lock the checkout to one payment method. Omit it to let the customer
   * pick on SePay's hosted page (bank transfer / NAPAS / card — whatever
   * the merchant account has enabled).
   */
  paymentMethod?: "CARD" | "BANK_TRANSFER" | "NAPAS_BANK_TRANSFER";
  customerId?: string;
};

/**
 * Builds the hidden-field form to POST to SePay's hosted checkout: all the
 * order/redirect params plus the HMAC-SHA256 `signature`. The checkout page
 * renders these as `<input type="hidden">` inside a `<form action={action}>`
 * and submits — SePay validates the signature, then redirects to its payment
 * page. No server-to-server call involved.
 */
export function buildCheckoutForm(input: BuildCheckoutFormInput): {
  action: string;
  fields: Record<string, string>;
} {
  const { merchantId, secretKey } = requireGatewayConfig();

  const fields: Record<string, string> = {
    order_amount: String(Math.round(input.amount)),
    merchant: merchantId,
    currency: "VND",
    operation: "PURCHASE",
    order_description: input.orderDescription,
    order_invoice_number: input.orderInvoiceNumber,
  };
  if (input.customerId) fields.customer_id = input.customerId;
  if (input.paymentMethod) fields.payment_method = input.paymentMethod;
  fields.success_url = input.successUrl;
  fields.error_url = input.errorUrl;
  fields.cancel_url = input.cancelUrl;

  // The browser creates hidden inputs with Object.entries(fields). SePay
  // requires that POST order to match the order used to sign the fields.
  fields.signature = buildSignature(fields, secretKey);
  return { action: getCheckoutInitUrl(), fields };
}

/**
 * Verifies the inbound IPN is actually from SePay. Matches the "Xác thực chữ
 * ký" / IPN auth described in the gateway docs: when the merchant's IPN auth
 * type is SECRET_KEY, SePay sends the key configured in its IPN settings as
 * `X-Secret-Key`. That key can differ from the merchant checkout signing key.
 */
export function verifyInboundWebhook(xSecretKeyHeader: string | null): boolean {
  const secretKey = getIpnSecretKey();
  if (!xSecretKeyHeader) return false;

  const expected = Buffer.from(secretKey);
  const actual = Buffer.from(xSecretKeyHeader);

  // timingSafeEqual throws on length mismatch rather than returning false —
  // guard that explicitly so a wrong-length key can't short-circuit into an
  // exception path instead of a clean "not authorized".
  if (expected.length !== actual.length) return false;
  return timingSafeEqual(expected, actual);
}

function getIpnSecretKey(): string {
  const { secretKey } = requireGatewayConfig();
  return process.env.SEPAY_WEBHOOK_API_KEY || secretKey;
}

/** The `X-Secret-Key` header value SePay itself would send — used by the dev-only local test-payment route to exercise the real verification path. */
export function buildIpnAuthHeaderForTesting(): string {
  return getIpnSecretKey();
}
