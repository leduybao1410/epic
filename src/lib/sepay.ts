import "server-only";
import { timingSafeEqual } from "node:crypto";

/**
 * Server-side helpers for SePay's bank-sync "Webhooks" product (developer.sepay.vn
 * — the product that watches a linked bank account and POSTs a webhook when a
 * matching transfer lands), NOT SePay's separate hosted "Payment Gateway"
 * checkout product (pay.sepay.vn, Merchant ID/Secret, redirect flow) — this
 * site keeps its own on-page QR + polling UI, so the bank-sync product is the
 * one that matches the existing architecture (same shape as the VietQR flow
 * it replaces).
 *
 * Unlike VietQR's official NAPAS API, generating the QR itself needs no
 * token, no merchant approval, and no network call at all: qr.sepay.vn (the
 * same free VietQR-compatible image generator SePay's own "Tạo QR Code
 * Online" tool uses) renders a scannable PNG directly from a GET URL built
 * from your bank account + amount + transfer content. `buildQrImageUrl()`
 * below is a pure string builder — no fetch, no caching, nothing that can
 * fail at request time the way VietQR's `token_generate` could.
 *
 * The only thing that DOES need verifying is the inbound webhook SePay calls
 * once a transfer clears — see `verifyInboundWebhook()`.
 *
 * IMPORTANT — verify against your own dashboard before going live: SePay's
 * docs are split across several pages (developer.sepay.vn/en/tien-ich-khac,
 * /sepay-webhooks/*, /bankhub/*) and the QR-image endpoint in particular is
 * lightly documented — double-check the `bank` param accepts your bank's
 * SePay/VietQR short name (see https://qr.sepay.vn/ for the current list)
 * once you have a real sandbox bank account linked.
 */

const SEPAY_BANK_CODE = process.env.SEPAY_BANK_CODE;
const SEPAY_BANK_ACCOUNT = process.env.SEPAY_BANK_ACCOUNT;
const SEPAY_ACCOUNT_NAME = process.env.SEPAY_ACCOUNT_NAME;
// The prefix SePay's "payment code" extraction is configured to recognize
// (Company → General settings in my.sepay.vn) — must match
// SEPAY_ORDER_CODE_PREFIX below so SePay's `code` field on the webhook
// payload actually picks our orderId back out of the transfer content.
const SEPAY_ORDER_CODE_PREFIX = process.env.SEPAY_ORDER_CODE_PREFIX ?? "EPIC";
// The secret configured on the webhook's "Security" step in my.sepay.vn
// (Auth method: API Key) — sent back to us as `Authorization: Apikey <key>`
// on every inbound call. See src/app/api/sepay/webhook/route.ts.
const SEPAY_WEBHOOK_API_KEY = process.env.SEPAY_WEBHOOK_API_KEY;

export class SepayConfigError extends Error {}

export function requireMerchantConfig() {
  if (!SEPAY_BANK_CODE || !SEPAY_BANK_ACCOUNT || !SEPAY_ACCOUNT_NAME) {
    throw new SepayConfigError(
      "SEPAY_BANK_CODE, SEPAY_BANK_ACCOUNT and SEPAY_ACCOUNT_NAME must be set — the bank account you linked to your SePay account (my.sepay.vn → Bank accounts, or Test mode → Bank accounts for the sandbox).",
    );
  }
  return {
    bankCode: SEPAY_BANK_CODE,
    bankAccount: SEPAY_BANK_ACCOUNT,
    accountName: SEPAY_ACCOUNT_NAME,
  };
}

function requireWebhookConfig() {
  if (!SEPAY_WEBHOOK_API_KEY) {
    throw new SepayConfigError(
      "SEPAY_WEBHOOK_API_KEY must be set (see .env.example) — this is the API Key you chose on the webhook's Security step in my.sepay.vn, not anything SePay generates for you.",
    );
  }
  return SEPAY_WEBHOOK_API_KEY;
}

/**
 * Generates a short correlation id used both as the SePay "payment code"
 * (embedded in the transfer content so SePay's content-matching extracts it
 * back into the webhook payload's `code` field) and as the key for our own
 * pending-order store, so the webhook can look the order straight back up.
 *
 * Prefixed with SEPAY_ORDER_CODE_PREFIX — keep that env var in sync with
 * whatever prefix rule you configure at Company → General settings in
 * my.sepay.vn, or SePay won't extract `code` from the transfer content and
 * the webhook will fall back to matching on amount alone (configurable, but
 * less reliable with several unpaid QRs open at once).
 */
export function generateSepayOrderId(): string {
  // SePay's payment-code template (Test mode/Company → Cấu hình) is, by
  // default, numeric-only for the suffix (6-8 digits, e.g. EPIC11111111) —
  // confirmed live against a real sandbox account. A base36/alphanumeric
  // suffix silently fails SePay's content-matching, so this must stay
  // digits-only. Date.now() mod 1e8 gives 8 digits, zero-padded so the
  // length is always exactly 8; collisions only matter within the ~15 min
  // pending-order TTL, and two orders would need to land in the exact same
  // millisecond modulo 1e8 to collide.
  const digits = (Date.now() % 100_000_000).toString().padStart(8, "0");
  return `${SEPAY_ORDER_CODE_PREFIX}${digits}`;
}

/** Strips Vietnamese diacritics — qr.sepay.vn's `holder`/`store` params must be plain ASCII. */
function toAsciiUpper(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\u0111/gi, "d")
    .toUpperCase();
}

export type BuildQrImageUrlInput = {
  /** From `generateSepayOrderId()` — sent as the transfer content. */
  orderId: string;
  /** VND, integer. */
  amount: number;
};

/**
 * Builds a qr.sepay.vn image URL for a dynamic (fixed-amount) VietQR code —
 * no API call, no auth, nothing that can be "down". The account/bank details
 * are already shown separately below the QR on the checkout page, so this
 * uses `template=qronly` (QR code only, no baked-in text) rather than
 * duplicating that info inside the image itself.
 */
export function buildQrImageUrl(input: BuildQrImageUrlInput): string {
  const { bankCode, bankAccount, accountName } = requireMerchantConfig();

  const params = new URLSearchParams({
    acc: bankAccount,
    bank: bankCode,
    amount: String(Math.round(input.amount)),
    des: input.orderId,
    template: "qronly",
    holder: toAsciiUpper(accountName),
  });

  return `https://qr.sepay.vn/img?${params.toString()}`;
}

/**
 * Verifies the inbound webhook call is actually from SePay. Matches the "API
 * Key" auth method configured on the webhook's Security step in
 * my.sepay.vn — SePay sends the key back as `Authorization: Apikey <key>`.
 *
 * API Key is the simplest of SePay's four auth options (None / API Key /
 * HMAC-SHA256 / OAuth 2.0) and enough for a single-webhook setup like this
 * one. If you want stronger protection later (recommended before scaling up
 * real volume), switch the webhook to HMAC-SHA256 in the dashboard and swap
 * this function for one that verifies `X-SePay-Signature` /
 * `X-SePay-Timestamp` against the raw request body instead — see
 * developer.sepay.vn/en/sepay-webhooks/xac-thuc.
 */
export function verifyInboundWebhook(authorizationHeader: string | null): boolean {
  const apiKey = requireWebhookConfig();
  if (!authorizationHeader?.startsWith("Apikey ")) return false;

  const provided = authorizationHeader.slice("Apikey ".length);
  const expected = Buffer.from(apiKey);
  const actual = Buffer.from(provided);

  // timingSafeEqual throws on length mismatch rather than returning false —
  // guard that explicitly so a wrong-length key can't short-circuit into an
  // exception path instead of a clean "not authorized".
  if (expected.length !== actual.length) return false;
  return timingSafeEqual(expected, actual);
}

/** The `Authorization` header value SePay itself would send — used by the dev-only local test-payment route to exercise the real verification path. */
export function buildWebhookAuthHeaderForTesting(): string {
  return `Apikey ${requireWebhookConfig()}`;
}
