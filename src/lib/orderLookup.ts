import "server-only";
import { fetchWithRetry } from "@/lib/httpRetry";

/**
 * Server-only client for the epic-order-codes WordPress plugin's `/lookup`
 * REST route. The `/track` page's proxy route (`/api/order-lookup`) uses this
 * to turn a customer's order code into status + shipping info. The shared
 * secret never reaches the browser — same pattern as `pendingOrders.ts`.
 *
 * Setup: install & activate the `epic-order-codes` plugin, set a shared
 * secret in **WooCommerce → Settings → Order Codes**, and put that same value
 * in `EPIC_ORDER_CODES_SHARED_SECRET` here.
 */

const WC_URL = process.env.WC_URL;
const EPIC_ORDER_CODES_SHARED_SECRET = process.env.EPIC_ORDER_CODES_SHARED_SECRET;

export class OrderLookupConfigError extends Error {}
export class OrderLookupApiError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
  ) {
    super(message);
  }
}

function requireConfig() {
  const missing = [
    !WC_URL && "WC_URL",
    !EPIC_ORDER_CODES_SHARED_SECRET && "EPIC_ORDER_CODES_SHARED_SECRET",
  ].filter(Boolean);
  if (missing.length) {
    throw new OrderLookupConfigError(
      `${missing.join(" and ")} must be set (see .env.example) — order lookup has nowhere to go without the epic-order-codes plugin.`,
    );
  }
  return { url: WC_URL!.replace(/\/$/, ""), secret: EPIC_ORDER_CODES_SHARED_SECRET! };
}

export type OrderLookupResult = {
  found: boolean;
  orderNumber: string;
  status: string;
  dateCreated: string | null;
  isPaid: boolean;
  paymentMethodTitle: string;
  /** Amount due on delivery — only > 0 for unpaid COD orders. */
  codAmount: number;
  trackingCode: string | null;
  trackingUrl: string | null;
  expectedDelivery: string | null;
};

export type OrderLookupNotFound = {
  found: false;
};

export async function lookupOrder(code: string): Promise<OrderLookupResult | OrderLookupNotFound> {
  const { url, secret } = requireConfig();

  let res: Response;
  try {
    res = await fetchWithRetry(
      `${url}/wp-json/epic-order-codes/v1/lookup?code=${encodeURIComponent(code)}`,
      {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          "X-Epic-Secret": secret,
        },
        cache: "no-store",
      },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown network error";
    throw new OrderLookupApiError(
      `Could not reach the epic-order-codes WordPress plugin: ${message}`,
    );
  }

  const json = await res.json().catch(() => null);

  // 404 with found:false is a legitimate "no such order code" — not an error.
  if (res.status === 404 && json && typeof json === "object" && (json as { found?: unknown }).found === false) {
    return { found: false } as OrderLookupNotFound;
  }

  if (!res.ok) {
    const message =
      json && typeof json === "object" && "message" in json
        ? String((json as { message: unknown }).message)
        : `epic-order-codes lookup failed (HTTP ${res.status})`;
    throw new OrderLookupApiError(message, res.status);
  }

  const result = json as OrderLookupResult & { found?: unknown };
  if (typeof result?.found !== "boolean") {
    throw new OrderLookupApiError("Unexpected response shape from order lookup.");
  }
  return result;
}
