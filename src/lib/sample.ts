import "server-only";
import { fetchWithRetry } from "@/lib/httpRetry";

/**
 * Server-only client for the `epic-sample-requests` WordPress module
 * (wordpress-plugins/epic-woocommerce-suite/modules/epic-sample-requests) —
 * NOT the WooCommerce REST API (this isn't a WooCommerce entity, just a
 * lead).
 *
 * Auth follows the same pattern as `epic-wholesale-inquiries`: a shared
 * secret sent as the `X-Epic-Secret` header, checked with `hash_equals()` on
 * the WordPress side. Set the same value in both EPIC_SAMPLE_SHARED_SECRET
 * here and WooCommerce → Sample Requests on the WordPress side.
 *
 * Reuses WC_URL (already required for the WooCommerce REST client) as the
 * WordPress site's base URL — both point at the same install.
 */

const WC_URL = process.env.WC_URL;
const EPIC_SAMPLE_SHARED_SECRET = process.env.EPIC_SAMPLE_SHARED_SECRET;

export class SampleConfigError extends Error {}
export class SampleApiError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

function requireConfig() {
  if (!WC_URL || !EPIC_SAMPLE_SHARED_SECRET) {
    throw new SampleConfigError(
      "WC_URL and EPIC_SAMPLE_SHARED_SECRET must be set (see .env.example).",
    );
  }
  return { url: WC_URL.replace(/\/$/, ""), secret: EPIC_SAMPLE_SHARED_SECRET };
}

export type SampleRequestInput = {
  name: string;
  /** Requester's email — validated by the route handler; used as the recipient of the thank-you confirmation email on the WordPress side. */
  email: string;
  phone: string;
  /** Province/city name (post-merger format, e.g. "Thành phố Hồ Chí Minh"). */
  province: string;
  /** Ward/commune name under `province` (post-merger format). */
  ward: string;
  /** Free-text street line (house number, street). */
  street: string;
  /** One of SAMPLE_TASTE_OPTIONS' values (see src/lib/data.ts) — validated by the route handler before this is called. */
  taste: string;
  /** Vietnamese label for `taste`, precomputed via SAMPLE_TASTE_LABELS_VI — staff read the notification email in Vietnamese regardless of which storefront locale the request was submitted from. */
  tasteLabelVi: string;
  /** One of SAMPLE_BREW_OPTIONS' values (see src/lib/data.ts) — validated by the route handler before this is called. */
  brew: string;
  /** Vietnamese label for `brew`, precomputed via SAMPLE_BREW_LABELS_VI. */
  brewLabelVi: string;
  /** BCP-47 locale the request was submitted in (e.g. "en", "vi") — informational only, shown in the notification email. */
  locale: string;
};

/**
 * Submits a free-sample request to WordPress, which emails the store's
 * sample-request notification address (see `Epic_Email_Sample_Request` in
 * the module). Throws `SampleConfigError` if env vars are missing,
 * `SampleApiError` for any non-2xx response or network failure the caller
 * should surface as a failed submission.
 */
export async function submitSampleRequest(input: SampleRequestInput): Promise<void> {
  const { url, secret } = requireConfig();

  let res: Response;
  try {
    res = await fetchWithRetry(`${url}/wp-json/epic-sample/v1/request`, {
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
    throw new SampleApiError(`Could not reach the sample request endpoint: ${message}`, undefined, err);
  }

  if (!res.ok) {
    const json = await res.json().catch(() => null);
    throw new SampleApiError(
      (json && typeof json === "object" && "message" in json
        ? String((json as { message: unknown }).message)
        : undefined) ?? `Sample request request failed (HTTP ${res.status})`,
      res.status,
      json,
    );
  }
}
