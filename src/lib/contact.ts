import "server-only";
import { fetchWithRetry } from "@/lib/httpRetry";

/**
 * Server-only client for the `epic-contact-requests` WordPress plugin's
 * custom REST endpoint (wordpress-plugins/epic-contact-requests) — NOT the
 * WooCommerce REST API (this isn't a WooCommerce entity, just a lead).
 *
 * Auth follows the same pattern as `epic-wholesale-inquiries`: a shared
 * secret sent as the `X-Epic-Secret` header, checked with `hash_equals()` on
 * the WordPress side. Set the same value in both
 * EPIC_CONTACT_SHARED_SECRET here and WooCommerce → Contact Requests on the
 * WordPress side.
 *
 * Reuses WC_URL (already required for the WooCommerce REST client) as the
 * WordPress site's base URL — both point at the same install.
 */

const WC_URL = process.env.WC_URL;
const EPIC_CONTACT_SHARED_SECRET = process.env.EPIC_CONTACT_SHARED_SECRET;

export class ContactConfigError extends Error {}
export class ContactApiError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

function requireConfig() {
  if (!WC_URL || !EPIC_CONTACT_SHARED_SECRET) {
    throw new ContactConfigError(
      "WC_URL and EPIC_CONTACT_SHARED_SECRET must be set (see .env.example).",
    );
  }
  return { url: WC_URL.replace(/\/$/, ""), secret: EPIC_CONTACT_SHARED_SECRET };
}

export type ContactRequestInput = {
  name: string;
  /** Optional — only validated (format) by the route handler when non-empty. */
  email: string;
  phone: string;
  /** When true, `province`/`ward`/`street` are required and the province must be Ho Chi Minh City. */
  directConsult: boolean;
  /** Province/city name (post-merger format, e.g. "Thành phố Hồ Chí Minh"). Empty unless `directConsult`. */
  province: string;
  /** Ward/commune name under `province`. Empty unless `directConsult`. */
  ward: string;
  /** Free-text street line (house number, street). Empty unless `directConsult`. */
  street: string;
  /** Optional free-text message — may be empty. */
  message: string;
  /** BCP-47 locale the request was submitted in (e.g. "en", "vi") — informational only, shown in the notification email. */
  locale: string;
};

/**
 * Submits a contact-form lead to WordPress, which emails the store's contact
 * notification address (see `Epic_Email_Contact_Request` in the plugin).
 * Throws `ContactConfigError` if env vars are missing, `ContactApiError` for
 * any non-2xx response or network failure the caller should surface as a
 * failed submission.
 */
export async function submitContactRequest(input: ContactRequestInput): Promise<void> {
  const { url, secret } = requireConfig();

  let res: Response;
  try {
    res = await fetchWithRetry(`${url}/wp-json/epic-contact/v1/request`, {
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
    throw new ContactApiError(`Could not reach the contact endpoint: ${message}`, undefined, err);
  }

  if (!res.ok) {
    const json = await res.json().catch(() => null);
    throw new ContactApiError(
      (json && typeof json === "object" && "message" in json
        ? String((json as { message: unknown }).message)
        : undefined) ?? `Contact request failed (HTTP ${res.status})`,
      res.status,
      json,
    );
  }
}
