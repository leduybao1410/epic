import {
  PublicApiError,
  isHoneypotTripped,
  jsonResponse,
  preflightResponse,
  rateLimitHeaders,
  readJsonBody,
  resolveLang,
  run,
  withMeta,
  withRateLimit,
} from "@/lib/public-api/core";
import { checkAgentGuard } from "@/lib/public-api/guard";
import { submitEventRegistration } from "@/lib/public-api/events";
import { verifyTurnstileForRequest } from "@/lib/turnstile";

export function OPTIONS() {
  return preflightResponse();
}

/**
 * Event registration. Requires a name plus **either** an email address or a
 * phone number; the phone number is stored as given and is never verified (no
 * OTP, no SMS). An already-registered contact returns `already_registered`
 * with the original code instead of an error, so a repeat submit is harmless.
 *
 * Abuse control: durable WordPress quota (`checkAgentGuard`) + honeypot +
 * Turnstile when `TURNSTILE_SECRET_KEY` is configured.
 */
export async function POST(request: Request) {
  return run(async () => {
    const lang = resolveLang(request);
    const body = await readJsonBody(request, 20 * 1024);
    const honeypot = isHoneypotTripped(body);

    const guard = await checkAgentGuard({
      route: "POST /events/registrations",
      request,
      honeypot,
    });
    if (!guard.allow) {
      throw new PublicApiError(
        429,
        "rate_limited",
        "Too many registration attempts. Please try again later.",
        guard.retryAfterSeconds || 60,
        guard.remaining,
      );
    }

    if (honeypot || guard.silent) {
      return jsonResponse(
        withMeta({ status: "confirmed", code: "EV-000000", waitlist_position: 0 }, { lang }),
        { status: 201, lang, headers: rateLimitHeaders(guard.remaining) },
      );
    }

    if (process.env.TURNSTILE_SECRET_KEY) {
      const gate = await verifyTurnstileForRequest(body.turnstileToken, request);
      if (!gate.ok) return gate.response;
    }

    const result = await submitEventRegistration(body, lang).catch((err) =>
      withRateLimit(err, guard.remaining),
    );

    if (result.status === "already_registered") {
      return jsonResponse(
        withMeta({ status: "already_registered", code: result.code }, { lang }),
        { status: 200, lang, headers: rateLimitHeaders(guard.remaining) },
      );
    }

    return jsonResponse(
      withMeta(
        {
          status: result.status,
          code: result.code,
          waitlist_position: result.waitlist_position,
          contact_channel: result.contact_channel,
          email_status: result.email_status,
        },
        { lang },
      ),
      { status: 201, lang, headers: rateLimitHeaders(guard.remaining) },
    );
  });
}
