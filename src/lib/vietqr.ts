import "server-only";
import QRCode from "qrcode";

/**
 * Server-only client for the official VietQR API (api.vietqr.vn / doc.vietqr.vn
 * — the NAPAS-backed merchant integration, not the vietqr.io/PayOS "Quick
 * Link"/hosted-checkout product). Used to create a dynamic, order-specific
 * VietQR code at checkout and to verify inbound payment-confirmation
 * webhooks.
 *
 * IMPORTANT — verify against your sandbox before going live: VietQR's own
 * docs (dev.vietqr.org / api.vietqr.vn) are inconsistent about field-name
 * casing (`transactionid` vs `transactionId`). Confirmed 2026-08-20 against
 * the real sandbox: `POST /token_generate` with Basic Auth using the
 * account VietQR issues (pattern `customer-<name>-user<n>` for both the
 * username AND — confusingly — a *different* value for the password, not
 * the same string) returns a real `access_token`. That account is entirely
 * separate from the username/password *we* chose and gave VietQR for their
 * inbound webhook call — two different credential pairs, two different env
 * vars, see below. Generate QR / Test Callback still need to be run once a
 * sandbox test bank account is available (ask VietQR for it — their own
 * instructions mention one is provided for testing).
 *
 * Credentials never reach the browser — every function here is called from
 * Next.js Route Handlers under `src/app/api/vietqr/*`.
 */

// dev.vietqr.org (sandbox) vs api.vietqr.org (production) — swap via env once
// VietQR approves the merchant for production.
const VIETQR_API_BASE = process.env.VIETQR_API_BASE ?? "https://dev.vietqr.org/vqr/api";
// Outbound: us -> VietQR. The account VietQR itself issues (Merchant Portal /
// onboarding email), used as Basic Auth against /token_generate.
const VIETQR_TOKEN_USERNAME = process.env.VIETQR_TOKEN_USERNAME;
const VIETQR_TOKEN_PASSWORD = process.env.VIETQR_TOKEN_PASSWORD;
// Inbound: VietQR -> us. The username/password *we* chose and sent VietQR
// for their Transaction Sync webhook call into /api/vietqr/webhook.
const VIETQR_WEBHOOK_USERNAME = process.env.VIETQR_WEBHOOK_USERNAME;
const VIETQR_WEBHOOK_PASSWORD = process.env.VIETQR_WEBHOOK_PASSWORD;
const VIETQR_BANK_CODE = process.env.VIETQR_BANK_CODE;
const VIETQR_BANK_ACCOUNT = process.env.VIETQR_BANK_ACCOUNT;
const VIETQR_ACCOUNT_NAME = process.env.VIETQR_ACCOUNT_NAME;

export class VietQrConfigError extends Error {}
export class VietQrApiError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

function requireTokenConfig() {
  if (!VIETQR_TOKEN_USERNAME || !VIETQR_TOKEN_PASSWORD) {
    throw new VietQrConfigError(
      "VIETQR_TOKEN_USERNAME and VIETQR_TOKEN_PASSWORD must be set (see .env.example) — this is the account VietQR itself issued, not the webhook credential we chose.",
    );
  }
  return { username: VIETQR_TOKEN_USERNAME, password: VIETQR_TOKEN_PASSWORD };
}

function requireWebhookConfig() {
  if (!VIETQR_WEBHOOK_USERNAME || !VIETQR_WEBHOOK_PASSWORD) {
    throw new VietQrConfigError(
      "VIETQR_WEBHOOK_USERNAME and VIETQR_WEBHOOK_PASSWORD must be set (see .env.example) — this is the credential we chose and sent VietQR for their inbound webhook call.",
    );
  }
  return { username: VIETQR_WEBHOOK_USERNAME, password: VIETQR_WEBHOOK_PASSWORD };
}

function requireMerchantConfig() {
  if (!VIETQR_BANK_CODE || !VIETQR_BANK_ACCOUNT || !VIETQR_ACCOUNT_NAME) {
    throw new VietQrConfigError(
      "VIETQR_BANK_CODE, VIETQR_BANK_ACCOUNT and VIETQR_ACCOUNT_NAME must be set — these come from the VietQR Merchant Portal once your merchant application is approved.",
    );
  }
  return {
    bankCode: VIETQR_BANK_CODE,
    bankAccount: VIETQR_BANK_ACCOUNT,
    accountName: VIETQR_ACCOUNT_NAME,
  };
}

type TokenResponse = {
  access_token: string;
  token_type: string;
  expires_in: number;
};

// Module-level cache. Each serverless invocation may start cold (no cache),
// which just means an extra token_generate call — acceptable at this
// traffic volume. `expires_in` defaults to 300s per VietQR's docs; we refresh
// 30s early to avoid racing the expiry mid-request.
let cachedToken: { value: string; expiresAt: number } | null = null;

async function getAccessToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now()) {
    return cachedToken.value;
  }

  const { username, password } = requireTokenConfig();
  const basicAuth = Buffer.from(`${username}:${password}`).toString("base64");

  const res = await fetch(`${VIETQR_API_BASE}/token_generate`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Basic ${basicAuth}`,
    },
    cache: "no-store",
  });

  // Confirmed against the real sandbox: a 401 comes back as Spring Boot's
  // default error shape (`{timestamp, status, error, message}`, `message`
  // often empty) — NOT the `{status:"FAILED", message}` shape VietQR's docs
  // show elsewhere. Handle both rather than trusting either.
  const json = (await res.json().catch(() => null)) as
    | TokenResponse
    | { status?: string | number; message?: string; error?: string }
    | null;

  if (!res.ok || !json || !("access_token" in json)) {
    const message =
      (json && "message" in json && json.message) ||
      (json && "error" in json && json.error) ||
      `VietQR token_generate failed (HTTP ${res.status})`;
    throw new VietQrApiError(message, res.status, json);
  }

  cachedToken = {
    value: json.access_token,
    expiresAt: Date.now() + Math.max(json.expires_in - 30, 30) * 1000,
  };
  return cachedToken.value;
}

async function vietQrFetch<T>(path: string, body: unknown): Promise<T> {
  const token = await getAccessToken();

  const res = await fetch(`${VIETQR_API_BASE}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
    cache: "no-store",
  });

  const json = await res.json().catch(() => null);

  if (!res.ok || (json && typeof json === "object" && "status" in json && json.status === "FAILED")) {
    const message =
      json && typeof json === "object" && "message" in json
        ? String((json as { message: unknown }).message)
        : `VietQR request to ${path} failed (HTTP ${res.status})`;
    throw new VietQrApiError(message, res.status, json);
  }

  return json as T;
}

/**
 * Generates a short, VietQR-safe correlation id: max 13 chars, used as both
 * `orderId` (sent to VietQR) and the key for our own pending-order store, so
 * the webhook can look the order straight back up by the `orderId` it echoes.
 */
export function generateVietQrOrderId(): string {
  const random = Math.random().toString(36).slice(2, 4).toUpperCase();
  return `V${Date.now().toString(36).toUpperCase()}${random}`;
}

export type GenerateQrInput = {
  /** From `generateVietQrOrderId()` — max 13 chars. */
  orderId: string;
  /** VND, integer. */
  amount: number;
};

type RawGenerateQrResult = {
  /**
   * Confirmed against the real sandbox 2026-08-20: this is the raw EMVCo/
   * VietQR payload TEXT (e.g. `000201010211385700...`), not an image and not
   * base64 PNG data — must be encoded into a QR image ourselves, see
   * `qrImage` below.
   */
  qrCode: string;
  /**
   * Confirmed against the real sandbox 2026-08-20: this is a link to
   * VietQR's own JS single-page app (`content-type: text/html`), not an
   * image URL — unusable as an `<img src>`.
   */
  qrLink?: string;
  content: string;
  orderId: string;
  amount: string;
  transactionId?: string;
  transactionRefId?: string;
};

export type GenerateQrResult = RawGenerateQrResult & {
  /** `qrCode` rendered into a scannable PNG, as a `data:image/png;base64,...` URL. */
  qrImage: string;
};

/** Creates a dynamic (single-use, fixed-amount) VietQR code for one checkout. */
export async function generateQr(input: GenerateQrInput): Promise<GenerateQrResult> {
  const { bankCode, bankAccount, accountName } = requireMerchantConfig();

  const result = await vietQrFetch<RawGenerateQrResult>("/qr/generate-customer", {
    bankCode,
    bankAccount,
    userBankName: accountName,
    // Correlation content VietQR's Test Callback / real callback echoes back —
    // reuse the orderId itself so a single value round-trips end to end.
    content: input.orderId,
    qrType: 0, // dynamic: fixed amount, single use
    amount: Math.round(input.amount),
    orderId: input.orderId,
    transType: "C", // credit — money coming IN to our account
  });

  const qrImage = await QRCode.toDataURL(result.qrCode, { margin: 1, width: 512 });
  return { ...result, qrImage };
}

/**
 * Verifies the inbound "Transaction Sync" callback is actually from VietQR.
 * Accepts either Basic Auth (the username/password *we* chose and sent
 * VietQR's onboarding team — `VIETQR_WEBHOOK_USERNAME`/`PASSWORD`, NOT the
 * `VIETQR_TOKEN_*` pair used above, which VietQR issued *to us* for the
 * opposite direction) or a Bearer token equal to that same webhook
 * password, since VietQR's docs describe both patterns in different places.
 * Tighten this to whichever one sandbox testing confirms once VietQR's
 * Test Callback tool is available.
 */
export function verifyInboundWebhook(authorizationHeader: string | null): boolean {
  const { username, password } = requireWebhookConfig();
  if (!authorizationHeader) return false;

  if (authorizationHeader.startsWith("Basic ")) {
    const decoded = Buffer.from(authorizationHeader.slice(6), "base64").toString("utf8");
    return decoded === `${username}:${password}`;
  }

  if (authorizationHeader.startsWith("Bearer ")) {
    const token = authorizationHeader.slice(7);
    return token === password;
  }

  return false;
}
