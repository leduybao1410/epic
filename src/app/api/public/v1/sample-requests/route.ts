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
import { makeReference, submitPublicSample } from "@/lib/public-api/forms";

export function OPTIONS() {
  return preflightResponse();
}

/**
 * Bot-friendly free-sample request — no Turnstile, no API key. Protected by
 * the agent guard (rate limit) + honeypot instead. The request is forwarded
 * to the same WordPress sample endpoint the website form uses, so storage and
 * staff notification behaviour are unchanged.
 */
export async function POST(request: Request) {
  return run(async () => {
    const lang = resolveLang(request);
    const body = await readJsonBody(request);
    const honeypot = isHoneypotTripped(body);

    const guard = await checkAgentGuard({
      route: "POST /sample-requests",
      request,
      honeypot,
    });
    if (!guard.allow) {
      throw new PublicApiError(
        429,
        "rate_limited",
        "Too many sample requests. Please try again later.",
        guard.retryAfterSeconds || 60,
        guard.remaining,
      );
    }

    // Honeypot tripped: return a synthetic success so a bot can't tell it was
    // filtered, but persist nothing and send no email.
    if (honeypot || guard.silent) {
      return jsonResponse(
        withMeta({ reference: makeReference("SMP"), status: "received" }, { lang }),
        { status: 201, lang, headers: rateLimitHeaders(guard.remaining) },
      );
    }

    const result = await submitPublicSample(body, lang).catch((err) =>
      withRateLimit(err, guard.remaining),
    );
    return jsonResponse(
      withMeta(
        {
          reference: result.reference,
          status: "received",
          nextSteps: "Our team will contact you to confirm the free sample delivery.",
        },
        { lang },
      ),
      { status: 201, lang, headers: rateLimitHeaders(guard.remaining) },
    );
  });
}
