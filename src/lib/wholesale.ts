import "server-only";
import { fetchWithRetry } from "@/lib/httpRetry";

/**
 * Server-only client for the `epic-wholesale-inquiries` WordPress plugin's
 * custom REST endpoint (wordpress-plugins/epic-wholesale-inquiries) — NOT
 * the WooCommerce REST API (this isn't a WooCommerce entity, just a lead).
 *
 * Auth follows the same pattern as `epic-payment-store`
 * (see wordpress-plugins/epic-payment-store/includes/class-rest-api.php):
 * a shared secret sent as the `X-Epic-Secret` header, checked with
 * `hash_equals()` on the WordPress side. Set the same value in both
 * EPIC_WHOLESALE_SHARED_SECRET here and WooCommerce → Wholesale Inquiries
 * on the WordPress side.
 *
 * Reuses WC_URL (already required for the WooCommerce REST client) as the
 * WordPress site's base URL — both point at the same install.
 */

const WC_URL = process.env.WC_URL;
const EPIC_WHOLESALE_SHARED_SECRET = process.env.EPIC_WHOLESALE_SHARED_SECRET;

export class WholesaleConfigError extends Error {}
export class WholesaleApiError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

function requireConfig() {
  if (!WC_URL || !EPIC_WHOLESALE_SHARED_SECRET) {
    throw new WholesaleConfigError(
      "WC_URL and EPIC_WHOLESALE_SHARED_SECRET must be set (see .env.example).",
    );
  }
  return { url: WC_URL.replace(/\/$/, ""), secret: EPIC_WHOLESALE_SHARED_SECRET };
}

export type WholesaleInquiryInput = {
  businessName: string;
  phone: string;
  contact: string;
  /** One of WHOLESALE_TOPIC_OPTIONS' values (see src/lib/data.ts) — validated by the route handler before this is called. */
  topic: string;
  /** Vietnamese label for `topic`, precomputed via WHOLESALE_TOPIC_LABELS_VI — staff read the notification email in Vietnamese regardless of which storefront locale the lead submitted from. */
  topicLabelVi: string;
  details: string;
  /** BCP-47 locale the lead submitted the form in (e.g. "en", "vi") — informational only, shown in the notification email. */
  locale: string;
};

/**
 * Submits a wholesale contact-form lead to WordPress, which emails the
 * store's wholesale-inquiry notification address (see
 * `Epic_Email_Wholesale_Inquiry` in the plugin). Throws
 * `WholesaleConfigError` if env vars are missing, `WholesaleApiError` for
 * any non-2xx response or network failure the caller should surface as a
 * failed submission.
 */
export async function submitWholesaleInquiry(input: WholesaleInquiryInput): Promise<void> {
  const { url, secret } = requireConfig();

  let res: Response;
  try {
    res = await fetchWithRetry(`${url}/wp-json/epic-wholesale/v1/inquiry`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Epic-Secret": secret,
      },
      body: JSON.stringify(input),
      cache: "no-store",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown network error";
    throw new WholesaleApiError(`Could not reach the wholesale inquiry endpoint: ${message}`, undefined, err);
  }

  if (!res.ok) {
    const json = await res.json().catch(() => null);
    throw new WholesaleApiError(
      (json && typeof json === "object" && "message" in json
        ? String((json as { message: unknown }).message)
        : undefined) ?? `Wholesale inquiry request failed (HTTP ${res.status})`,
      res.status,
      json,
    );
  }
}
