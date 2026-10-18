import "server-only";
import { NextResponse } from "next/server";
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

/** Best-effort end-user IP for siteverify's optional `remoteip` — first entry of X-Forwarded-For. */
export function getClientIp(request: Request): string | null {
  const xff = request.headers.get("x-forwarded-for");
  return xff ? xff.split(",")[0].trim() : null;
}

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
    action?: string;
    hostname?: string;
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

/**
 * Convenience wrapper for route handlers: verifies the `turnstileToken` the
 * client submitted in its JSON body and returns a ready-to-send rejection
 * `NextResponse` on failure. Usage:
 *
 *   const gate = await verifyTurnstileForRequest(body?.turnstileToken, request);
 *   if (!gate.ok) return gate.response;
 *
 * Rejection is fail-closed — 400 for a failed/invalid token, 500 when the
 * secret isn't configured, and any Cloudflare verification outage also
 * fails closed (see verifyTurnstileToken).
 */
export async function verifyTurnstileForRequest(
  turnstileToken: unknown,
  request: Request,
  options: { action?: string; allowedHostnames?: string[] } = {},
): Promise<{ ok: true } | { ok: false; response: NextResponse }> {
  if (!SECRET) {
    return { ok: false, response: NextResponse.json({ error: "Bot protection is not configured." }, { status: 503 }) };
  }
  let valid: boolean;
  try {
    const token = String(turnstileToken ?? "");
    if (!token || token.length > 2048) valid = false;
    else {
      const body = new URLSearchParams({ secret: SECRET ?? "", response: token });
      const remoteIp = getClientIp(request);
      if (remoteIp) body.set("remoteip", remoteIp);
      const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
        method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: body.toString(), cache: "no-store", signal: AbortSignal.timeout(5000),
      });
      const data = await response.json().catch(() => null) as { success?: boolean; action?: string; hostname?: string } | null;
      valid = response.ok && data?.success === true
        && (!options.action || data.action === options.action)
        && (!options.allowedHostnames?.length || options.allowedHostnames.includes(data.hostname ?? ""));
    }
  } catch (err) {
    if (err instanceof TurnstileConfigError) {
      return { ok: false, response: NextResponse.json({ error: err.message }, { status: 500 }) };
    }
    throw err;
  }

  if (valid) {
    return { ok: true };
  }
  return {
    ok: false,
    response: NextResponse.json(
      { error: "Captcha verification failed. Please try again." },
      { status: 400 },
    ),
  };
}
