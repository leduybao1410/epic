import "server-only";
import { NextResponse } from "next/server";
import { DEFAULT_LOCALE, isSupportedLocale } from "@/i18n/paths";
import type { Locale } from "@/i18n/types";

/**
 * Shared plumbing for the bot-facing public API (see AI_BOT_API_PLAN.md).
 * Everything under src/app/api/public/v1 uses these helpers so the response
 * envelope, CORS behaviour, language resolution, validation and error shape
 * stay identical across routes — and so the MCP endpoint (src/app/api/mcp)
 * can reuse the exact same handler semantics.
 *
 * This namespace is deliberately unauthenticated: reads and the handful of
 * write actions (sample / quote / newsletter) are open to any caller. Abuse
 * is contained by rate-limiting + a honeypot in the companion WordPress
 * module `epic-agent-api` (see src/lib/public-api/guard.ts), not a captcha.
 */

export const PUBLIC_API_VERSION = "1";
export const PUBLIC_API_BASE = "/api/public/v1";
export const PUBLIC_API_NAME = "Epic Coffee Roaster Public API";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept, Accept-Language, MCP-Protocol-Version",
  "Access-Control-Max-Age": "86400",
};

export type ApiMeta = Record<string, unknown> & { lang?: Locale };
export type ApiEnvelope<T> = { data: T; meta?: ApiMeta };

/** Thrown by route helpers; converted to a consistent JSON error by `run()`. */
export class PublicApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly retryAfterSeconds?: number,
    /** Guard budget left after this call, when the route consulted the guard. */
    public readonly rateLimitRemaining?: number,
  ) {
    super(message);
    this.name = "PublicApiError";
  }
}

export function corsHeaders(): Record<string, string> {
  return { ...CORS_HEADERS };
}

/**
 * Rate-limit budget headers for a guarded response. `remaining` is `-1` (or
 * undefined) when the guard is not configured/unreachable, in which case no
 * headers are emitted — callers must never see a fictitious budget.
 */
export function rateLimitHeaders(remaining?: number): Record<string, string> {
  if (typeof remaining !== "number" || remaining < 0) return {};
  return { "X-RateLimit-Remaining": String(remaining) };
}

export function jsonResponse(
  body: unknown,
  init?: { status?: number; lang?: Locale; headers?: Record<string, string> },
): NextResponse {
  const headers: Record<string, string> = { ...CORS_HEADERS, ...(init?.headers ?? {}) };
  // The response body varies by requested language and (for CORS) by origin.
  headers["Vary"] = "Accept-Language, Origin";
  // Public reads must never be cached stale — price/stock are live from
  // WooCommerce. Writes are per-request anyway.
  headers["Cache-Control"] = "no-store";
  if (init?.lang) headers["Content-Language"] = init.lang;
  return NextResponse.json(body, { status: init?.status ?? 200, headers });
}

export function apiError(
  message: string,
  code: string,
  status: number,
  retryAfterSeconds?: number,
  extraHeaders?: Record<string, string>,
): NextResponse {
  const headers: Record<string, string> = { ...(extraHeaders ?? {}) };
  if (retryAfterSeconds && retryAfterSeconds > 0) {
    headers["Retry-After"] = String(retryAfterSeconds);
  }
  return jsonResponse({ error: message, code }, { status, headers });
}

/** 204 preflight for every public route. */
export function preflightResponse(): NextResponse {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

/** Wraps a handler so PublicApiError and unexpected failures return the
 *  documented `{ error, code }` shape instead of an HTML error page. */
export async function run(handler: () => Promise<NextResponse>, request?: Request): Promise<NextResponse> {
  try {
    if (request) {
      const { checkAgentGuard } = await import("@/lib/public-api/guard");
      const guard = await checkAgentGuard({ action: "read", route: "public_read", request });
      if (!guard.allow) {
        return apiError("Too many requests. Please try again later.", "rate_limited", 429, guard.retryAfterSeconds || 60);
      }
    }
    return await handler();
  } catch (err) {
    if (err instanceof PublicApiError) {
      return apiError(
        err.message,
        err.code,
        err.status,
        err.retryAfterSeconds,
        rateLimitHeaders(err.rateLimitRemaining),
      );
    }
    console.error("[public-api] unhandled error", err);
    return apiError("Internal server error.", "internal_error", 500);
  }
}

/**
 * Language resolution: explicit `?lang=` wins, then the first supported
 * `Accept-Language` tag, then English. Structural fields (ids, slugs, prices,
 * attributes) never change with language; only descriptive copy does.
 */
export function resolveLang(request: Request): Locale {
  const url = new URL(request.url);
  const qLang = url.searchParams.get("lang");
  if (qLang && isSupportedLocale(qLang.toLowerCase())) return qLang.toLowerCase() as Locale;

  const accept = request.headers.get("accept-language");
  if (accept) {
    for (const part of accept.split(",")) {
      const tag = part.trim().split(";")[0]?.split("-")[0]?.toLowerCase();
      if (isSupportedLocale(tag)) return tag;
    }
  }
  return DEFAULT_LOCALE;
}

/** Re-throws a PublicApiError carrying the guard's remaining budget, so that
 *  a validation failure *after* the guard ran still reports
 *  `X-RateLimit-Remaining` (instead of silently dropping the budget). Returns
 *  `never`, so it is safe to call from a `catch` block. */
export function withRateLimit(err: unknown, remaining: number): never {
  if (err instanceof PublicApiError && typeof remaining === "number" && remaining >= 0) {
    throw new PublicApiError(
      err.status,
      err.code,
      err.message,
      err.retryAfterSeconds,
      remaining,
    );
  }
  throw err;
}

export function withMeta<T>(data: T, meta?: ApiMeta): ApiEnvelope<T> {
  return meta ? { data, meta } : { data };
}

export type Pagination = { limit: number; offset: number };

export function parsePagination(
  url: URL,
  opts?: { defaultLimit?: number; maxLimit?: number },
): Pagination {
  const defaultLimit = opts?.defaultLimit ?? 20;
  const maxLimit = opts?.maxLimit ?? 100;
  const rawLimit = Number.parseInt(url.searchParams.get("limit") ?? "", 10);
  const rawOffset = Number.parseInt(url.searchParams.get("offset") ?? "", 10);
  const limit =
    Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, maxLimit) : defaultLimit;
  const offset = Number.isFinite(rawOffset) && rawOffset > 0 ? rawOffset : 0;
  return { limit, offset };
}

const MAX_BODY_BYTES = 10 * 1024;

/** Reads and validates a JSON object body, enforcing content type + size. */
export async function readJsonBody(
  request: Request,
  maxBytes = MAX_BODY_BYTES,
): Promise<Record<string, unknown>> {
  const contentType = (request.headers.get("content-type") ?? "").toLowerCase();
  if (!contentType.includes("application/json")) {
    throw new PublicApiError(
      415,
      "unsupported_media_type",
      "Content-Type must be application/json.",
    );
  }
  const text = await request.text();
  if (new TextEncoder().encode(text).length > maxBytes) {
    throw new PublicApiError(
      413,
      "payload_too_large",
      `Request body must be under ${Math.floor(maxBytes / 1024)} KB.`,
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new PublicApiError(400, "invalid_json", "Request body is not valid JSON.");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new PublicApiError(400, "invalid_body", "Request body must be a JSON object.");
  }
  return parsed as Record<string, unknown>;
}

/**
 * Honeypot check. The field is never part of the documented schema — normal
 * callers omit it. A non-empty value means an over-eager bot filled every
 * input on a page it scraped; the route returns a synthetic success without
 * persisting anything. `website` / `company_website` are common alternate
 * names so a bot guessing at a contact form still trips it.
 */
export function isHoneypotTripped(body: Record<string, unknown>): boolean {
  for (const key of ["_hp", "website", "company_website"]) {
    const v = body[key];
    if (typeof v === "string" && v.trim().length > 0) return true;
    if (typeof v === "number" && v !== 0) return true;
    if (typeof v === "boolean" && v) return true;
  }
  return false;
}

/**
 * End-user IP used as the rate-limit key, forwarded to the WordPress guard.
 *
 * Trust order matters: a client can freely set `X-Forwarded-For`, so its
 * FIRST hop is NOT usable (an attacker could rotate it to evade the limit).
 * Prefer platform-set headers (Vercel overwrites `x-real-ip` /
 * `x-vercel-forwarded-for` with the peer address), and only fall back to the
 * LAST `x-forwarded-for` hop — the address appended by the closest trusted
 * proxy — for local dev / other hosts.
 */
export function getClientIp(request: Request): string | null {
  const real = request.headers.get("x-real-ip");
  if (real?.trim()) return real.trim();

  const vercelForwarded = request.headers.get("x-vercel-forwarded-for");
  if (vercelForwarded) {
    const first = vercelForwarded.split(",")[0]?.trim();
    if (first) return first;
  }

  const xff = request.headers.get("x-forwarded-for");
  if (xff) {
    const hops = xff
      .split(",")
      .map((hop) => hop.trim())
      .filter(Boolean);
    return hops.length > 0 ? hops[hops.length - 1] : null;
  }

  return null;
}

export function getUserAgent(request: Request): string {
  return (request.headers.get("user-agent") ?? "").slice(0, 300);
}
