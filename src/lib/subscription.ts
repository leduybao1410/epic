import "server-only";
import { fetchWithRetry } from "@/lib/httpRetry";

/**
 * Server-only client for the `epic-newsletter-subscription` WordPress
 * plugin's custom REST endpoint (wordpress-plugins/epic-newsletter-subscription) —
 * NOT the WooCommerce REST API (a subscriber isn't a WooCommerce entity).
 *
 * Auth follows the same pattern as `epic-wholesale-inquiries` (see
 * wordpress-plugins/epic-wholesale-inquiries/includes/class-rest-api.php):
 * a shared secret sent as the `X-Epic-Secret` header, checked with
 * `hash_equals()` on the WordPress side. Set the same value in both
 * EPIC_NEWSLETTER_SHARED_SECRET here and WooCommerce → Newsletter
 * Subscribers on the WordPress side.
 *
 * Reuses WC_URL (already required for the WooCommerce REST client) as the
 * WordPress site's base URL — both point at the same install.
 */

const WC_URL = process.env.WC_URL;
const EPIC_NEWSLETTER_SHARED_SECRET = process.env.EPIC_NEWSLETTER_SHARED_SECRET;

export class NewsletterConfigError extends Error {}
export class NewsletterApiError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

function requireConfig() {
  if (!WC_URL || !EPIC_NEWSLETTER_SHARED_SECRET) {
    throw new NewsletterConfigError(
      "WC_URL and EPIC_NEWSLETTER_SHARED_SECRET must be set (see .env.example).",
    );
  }
  return { url: WC_URL.replace(/\/$/, ""), secret: EPIC_NEWSLETTER_SHARED_SECRET };
}

export type NewsletterSubscriptionInput = {
  email: string;
  /** BCP-47 locale the visitor subscribed in (e.g. "en", "vi") — informational only, shown in the notification email. */
  locale: string;
};

/**
 * Submits a newsletter subscription to WordPress, which records it in its
 * own table and emails the store's newsletter notification address (see
 * `Epic_Email_Newsletter_Subscription` in the plugin). Idempotent: an
 * already-subscribed address returns `ok: true` with `already: true`.
 * Throws `NewsletterConfigError` if env vars are missing,
 * `NewsletterApiError` for any non-2xx response or network failure the
 * caller should surface as a failed submission.
 */
export async function submitNewsletterSubscription(
  input: NewsletterSubscriptionInput,
): Promise<{ ok: true; already?: boolean }> {
  const { url, secret } = requireConfig();

  let res: Response;
  try {
    res = await fetchWithRetry(`${url}/wp-json/epic-newsletter/v1/subscribe`, {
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
    throw new NewsletterApiError(`Could not reach the newsletter subscription endpoint: ${message}`, undefined, err);
  }

  if (!res.ok) {
    const json = await res.json().catch(() => null);
    throw new NewsletterApiError(
      (json && typeof json === "object" && "message" in json
        ? String((json as { message: unknown }).message)
        : undefined) ?? `Newsletter subscription request failed (HTTP ${res.status})`,
      res.status,
      json,
    );
  }

  const body = await res.json().catch(() => null);
  return {
    ok: true,
    already: Boolean(body && typeof body === "object" && (body as { already?: unknown }).already),
  };
}
