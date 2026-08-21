import "server-only";
import { fetchWithRetry } from "@/lib/httpRetry";

/**
 * Server-side verification for Cloudflare Turnstile tokens minted by
 * src/components/Turnstile.tsx. The browser sends its token with each form
 * submission; this exchanges it with Cloudflare's siteverify endpoint
 * (https://challenges.cloudflare.com/turnstile/v0/siteverify) before the
 * API route does anything with the submission.
 *
 * Set TURNSTILE_SECRET_KEY here and NEXT_PUBLIC_TURNSTILE_SITE_KEY on the
 * client (same Cloudflare site) — see .env.example.
 */

const SECRET = process.env.TURNSTILE_SECRET_KEY;

export class TurnstileConfigError extends Error {}

/**
 * @param token     The Turnstile token the browser submitted.
 * @param remoteIp  The end user's IP (best-effort; passed as siteverify's
 *                  optional `remoteip` for stricter validation). May be
 *                  null/undefined when the reverse proxy doesn't expose it.
 * @returns true only when Cloudflare confirms the token is valid. Returns
 *          false for any non-2xx from Cloudflare's endpoint too — a
 *          verification outage must fail-closed (block the form), never
 *          fail-open.
 */
export async function verifyTurnstileToken(
  token: string,
  remoteIp?: string | null,
): Promise<boolean> {
  if (!SECRET) {
    throw new TurnstileConfigError(
      "TURNSTILE_SECRET_KEY must be set (see .env.example).",
    );
  }
  if (!token) {
    return false;
  }

  const body = new URLSearchParams({ secret: SECRET, response: token });
  if (remoteIp) {
    body.set("remoteip", remoteIp);
  }

  let res: Response;
  try {
    res = await fetchWithRetry(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: body.toString(),
        cache: "no-store",
      },
    );
  } catch (err) {
    console.error("Turnstile siteverify request failed", err);
    return false;
  }

  if (!res.ok) {
    console.error(`Turnstile siteverify returned HTTP ${res.status}`);
    return false;
  }

  const data = (await res.json().catch(() => null)) as {
    success?: boolean;
    "error-codes"?: string[];
  } | null;

  if (!data) {
    return false;
  }
  const errorCodes = data["error-codes"];
  if (errorCodes?.length) {
    console.error(`Turnstile siteverify error codes: ${errorCodes.join(", ")}`);
  }
  return data.success === true;
}
