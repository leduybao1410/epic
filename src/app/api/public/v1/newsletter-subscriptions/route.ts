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
import { submitPublicNewsletter } from "@/lib/public-api/forms";

export function OPTIONS() {
  return preflightResponse();
}

/**
 * Newsletter subscription, bot-friendly. Mirrors the footer form's existing
 * single opt-in behaviour (the WordPress plugin already sends a thank-you
 * confirmation email); an `already: true` result means the address was
 * already on the list and is returned as success, not an error.
 */
export async function POST(request: Request) {
  return run(async () => {
    const lang = resolveLang(request);
    const body = await readJsonBody(request);
    const honeypot = isHoneypotTripped(body);

    const guard = await checkAgentGuard({
      route: "POST /newsletter-subscriptions",
      request,
      honeypot,
    });
    if (!guard.allow) {
      throw new PublicApiError(
        429,
        "rate_limited",
        "Too many subscription attempts. Please try again later.",
        guard.retryAfterSeconds || 60,
        guard.remaining,
      );
    }

    if (honeypot || guard.silent) {
      return jsonResponse(
        withMeta({ status: "subscribed" }, { lang }),
        { status: 201, lang, headers: rateLimitHeaders(guard.remaining) },
      );
    }

    const result = await submitPublicNewsletter(body, lang).catch((err) =>
      withRateLimit(err, guard.remaining),
    );
    return jsonResponse(
      withMeta(
        {
          status: result.already ? "already_subscribed" : "subscribed",
        },
        { lang },
      ),
      { status: 201, lang, headers: rateLimitHeaders(guard.remaining) },
    );
  });
}
