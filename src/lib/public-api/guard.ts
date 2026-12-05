import "server-only";
import { observedFetch } from "@/lib/wordpress-traffic";
import { getClientIp, getUserAgent } from "@/lib/public-api/core";
import { PublicApiError } from "@/lib/public-api/core";

/**
 * Server-only client for the companion WordPress module `epic-agent-api`'s
 * `/guard` route (wordpress-plugins/epic-woocommerce-suite/modules/epic-agent-api).
 *
 * Public reads, order lookups and writes share durable WordPress quotas.
 *
 * Guard failures fail closed: serving without a verdict would bypass quota.
 */

export type GuardResult = {
  allow: boolean;
  /** Honeypot tripped — return a synthetic success without persisting. */
  silent: boolean;
  retryAfterSeconds: number;
  remaining: number;
};

export async function checkAgentGuard(input: {
  route: string;
  request: Request;
  action?: "mcp" | "read" | "order" | "write" | "chat";
  honeypot?: boolean;
  chatSession?: string;
}): Promise<GuardResult> {
  const url = process.env.WC_URL?.replace(/\/$/, "");
  const secret = process.env.EPIC_AGENT_SHARED_SECRET;

  if (!url || !secret) {
    throw new PublicApiError(503, "guard_unavailable", "Rate limiting is temporarily unavailable.", 30);
  }

  const body = {
    route: input.route,
    clientIp: getClientIp(input.request) ?? "",
    userAgent: getUserAgent(input.request),
    honeypot: Boolean(input.honeypot),
    chatSession: input.chatSession,
  };

  let res: Response;
  try {
    res = await observedFetch(`${url}/wp-json/epic-agent/v1/guard`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Epic-Secret": secret,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(2000),
      body: JSON.stringify({
        ...body,
        action: input.action ?? "write",
      }),
    });
  } catch (err) {
    console.error("[public-api] agent guard unavailable", err instanceof Error ? err.name : "unknown");
    throw new PublicApiError(503, "guard_unavailable", "Rate limiting is temporarily unavailable.", 30);
  }

  if (!res.ok) {
    console.error(`[public-api] agent guard returned HTTP ${res.status}`);
    throw new PublicApiError(503, "guard_unavailable", "Rate limiting is temporarily unavailable.", 30);
  }

  const json = (await res.json().catch(() => null)) as Partial<GuardResult> | null;
  if (!json || typeof json.allow !== "boolean" || typeof json.silent !== "boolean"
    || typeof json.retryAfterSeconds !== "number" || !Number.isFinite(json.retryAfterSeconds) || json.retryAfterSeconds < 0
    || typeof json.remaining !== "number" || !Number.isFinite(json.remaining)) {
    throw new PublicApiError(503, "guard_unavailable", "Rate limiting is temporarily unavailable.", 30);
  }

  return {
    allow: json.allow,
    silent: Boolean(json.silent),
    retryAfterSeconds: Number(json.retryAfterSeconds ?? 0) || 0,
    remaining: Number(json.remaining ?? -1),
  };
}
