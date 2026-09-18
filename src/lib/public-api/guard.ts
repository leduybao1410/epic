import "server-only";
import { fetchWithRetry } from "@/lib/httpRetry";
import { getClientIp, getUserAgent } from "@/lib/public-api/core";

/**
 * Server-only client for the companion WordPress module `epic-agent-api`'s
 * `/guard` route (wordpress-plugins/epic-woocommerce-suite/modules/epic-agent-api).
 *
 * Every public write first asks WordPress whether this caller is within its
 * rate limit. WordPress is the durable store (transients survive across
 * Vercel's ephemeral function instances), so one shared counter covers every
 * instance. Same shared-secret pattern as the other epic-* modules.
 *
 * Failure policy: fail OPEN. If the module isn't installed yet (no secret) or
 * WordPress is briefly unreachable, writes are allowed through rather than
 * taking the whole public API down — the write itself then fails against
 * WordPress anyway if the outage is real. The trade-off is documented in
 * AI_BOT_API_PLAN.md §8.
 */

export type GuardResult = {
  allow: boolean;
  /** Honeypot tripped — return a synthetic success without persisting. */
  silent: boolean;
  retryAfterSeconds: number;
  remaining: number;
};

const ALLOW_DEFAULT: GuardResult = {
  allow: true,
  silent: false,
  retryAfterSeconds: 0,
  remaining: -1,
};

export async function checkAgentGuard(input: {
  route: string;
  request: Request;
  honeypot?: boolean;
}): Promise<GuardResult> {
  const url = process.env.WC_URL?.replace(/\/$/, "");
  const secret = process.env.EPIC_AGENT_SHARED_SECRET;

  if (!url || !secret) {
    return ALLOW_DEFAULT;
  }

  const body = {
    route: input.route,
    clientIp: getClientIp(input.request) ?? "",
    userAgent: getUserAgent(input.request),
    honeypot: Boolean(input.honeypot),
  };

  let res: Response;
  try {
    res = await fetchWithRetry(`${url}/wp-json/epic-agent/v1/guard`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Epic-Secret": secret,
      },
      body: JSON.stringify(body),
      cache: "no-store",
    });
  } catch (err) {
    console.error("[public-api] agent guard unreachable, failing open", err);
    return ALLOW_DEFAULT;
  }

  if (!res.ok) {
    console.error(`[public-api] agent guard returned HTTP ${res.status}, failing open`);
    return ALLOW_DEFAULT;
  }

  const json = (await res.json().catch(() => null)) as Partial<GuardResult> | null;
  if (!json || typeof json.allow !== "boolean") {
    return ALLOW_DEFAULT;
  }

  return {
    allow: json.allow,
    silent: Boolean(json.silent),
    retryAfterSeconds: Number(json.retryAfterSeconds ?? 0) || 0,
    remaining: Number(json.remaining ?? -1),
  };
}
