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
import { makeReference, submitPublicQuote } from "@/lib/public-api/forms";

export function OPTIONS() {
  return preflightResponse();
}

/**
 * Wholesale / OEM / café-setup quote request, bot-friendly. Wholesale pricing
 * itself is never returned by the API — this is how a bot asks for it.
 */
export async function POST(request: Request) {
  return run(async () => {
    const lang = resolveLang(request);
    const body = await readJsonBody(request);
    const honeypot = isHoneypotTripped(body);

    const guard = await checkAgentGuard({
      route: "POST /quote-requests",
      request,
      honeypot,
    });
    if (!guard.allow) {
      throw new PublicApiError(
        429,
        "rate_limited",
        "Too many quote requests. Please try again later.",
        guard.retryAfterSeconds || 60,
        guard.remaining,
      );
    }

    if (honeypot || guard.silent) {
      return jsonResponse(
        withMeta({ reference: makeReference("QTE"), status: "received" }, { lang }),
        { status: 201, lang, headers: rateLimitHeaders(guard.remaining) },
      );
    }

    const result = await submitPublicQuote(body, lang).catch((err) =>
      withRateLimit(err, guard.remaining),
    );
    return jsonResponse(
      withMeta(
        {
          reference: result.reference,
          status: "received",
          nextSteps:
            "Our team will follow up with a sample kit and pricing (minimum 5kg/month).",
        },
        { lang },
      ),
      { status: 201, lang, headers: rateLimitHeaders(guard.remaining) },
    );
  });
}
