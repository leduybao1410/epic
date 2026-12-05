import "server-only";
import { observedFetch } from "@/lib/wordpress-traffic";

/**
 * Wraps `fetch` with a short retry-with-backoff for transient network
 * failures — specifically `TypeError: fetch failed` with an ECONNRESET/
 * ETIMEDOUT/EPIPE cause, which is a known pattern on Vercel's Node runtime
 * (undici reusing a pooled keep-alive connection the remote server already
 * closed). Every outbound call this site makes (ViettelPost, WooCommerce, SePay,
 * the epic-payment-store plugin) goes through this so a single dropped
 * connection doesn't surface as an opaque, unretried 500 to the customer.
 *
 * Only retries genuine network-layer failures — an actual HTTP error
 * response (4xx/5xx with a body) is returned as-is on the first try and
 * left for the caller to interpret, since retrying a real API error
 * (e.g. invalid credentials) wouldn't help.
 */
export async function fetchWithRetry(
  input: string,
  init: RequestInit,
  options: { retries?: number; backoffMs?: number; onAttempt?: (attempt: number) => void } = {},
): Promise<Response> {
  const retries = options.retries ?? 2;
  const backoffMs = options.backoffMs ?? 300;

  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    options.onAttempt?.(attempt + 1);
    try {
      return await observedFetch(input, init, attempt);
    } catch (err) {
      lastErr = err;
      if (!isRetryableNetworkError(err) || attempt === retries) throw err;
      await new Promise((resolve) => setTimeout(resolve, backoffMs * (attempt + 1)));
    }
  }
  // Unreachable — the loop above always returns or throws — but keeps
  // TypeScript happy about a return path.
  throw lastErr;
}

function isRetryableNetworkError(err: unknown): boolean {
  if (!(err instanceof TypeError)) return false;
  const cause = (err as { cause?: { code?: string } }).cause;
  const retryableCodes = new Set(["ECONNRESET", "ETIMEDOUT", "EPIPE", "ECONNREFUSED"]);
  return (
    err.message.includes("fetch failed") &&
    (!cause?.code || retryableCodes.has(cause.code))
  );
}
