import "server-only";
import { fetchWithRetry } from "@/lib/httpRetry";
import { identityHeader } from "@/lib/epicIdentity";

/**
 * Server-only client for the `epic-wholesale-orders` WordPress plugin's REST
 * routes (wordpress-plugins/epic-wholesale-orders) — the wholesale ordering
 * backend for the account area's /account/wholesale page. NOT the WooCommerce
 * REST API: wholesale orders live in the plugin's own CPT, never as shop
 * orders, and never reduce stock.
 *
 * Auth follows the same pattern as `epic-account-linking`: a shared secret in
 * the `X-Epic-Secret` header, checked with `hash_equals()` on the WordPress
 * side. The customer identity is the verified session's `sub` (Google) plus
 * email fallback — the plugin resolves it to a WooCommerce customer itself and
 * never trusts a client-supplied identity or price.
 */

const WC_URL = process.env.WC_URL;
const EPIC_WHOLESALE_ORDERS_SHARED_SECRET = process.env.EPIC_WHOLESALE_ORDERS_SHARED_SECRET;

export class WholesaleOrdersConfigError extends Error {}
export class WholesaleOrdersApiError extends Error {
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
    !EPIC_WHOLESALE_ORDERS_SHARED_SECRET && "EPIC_WHOLESALE_ORDERS_SHARED_SECRET",
  ].filter(Boolean);
  if (missing.length) {
    throw new WholesaleOrdersConfigError(
      `${missing.join(" and ")} must be set (see .env.example) — the wholesale page has nowhere to read products or store orders without the epic-wholesale-orders plugin.`,
    );
  }
  return { url: WC_URL!.replace(/\/$/, ""), secret: EPIC_WHOLESALE_ORDERS_SHARED_SECRET! };
}

async function pluginFetch<T>(
  path: string,
  options: {
    method?: "GET" | "POST";
    body?: unknown;
    params?: Record<string, string>;
    identity?: { sub: string; email: string };
  } = {},
): Promise<T> {
  const { url, secret } = requireConfig();

  const qs = new URLSearchParams(options.params ?? {});
  const query = qs.toString();

  let res: Response;
  try {
    res = await fetchWithRetry(`${url}/wp-json/epic-wholesale-orders/v1${path}${query ? `?${query}` : ""}`, {
      method: options.method ?? "GET",
      headers: {
        "Content-Type": "application/json",
        "X-Epic-Secret": secret,
        ...(options.identity ? identityHeader(options.identity) : {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      cache: "no-store",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown network error";
    throw new WholesaleOrdersApiError(
      `Could not reach the epic-wholesale-orders WordPress plugin (${path}): ${message}`,
    );
  }

  const json = await res.json().catch(() => null);

  if (!res.ok) {
    const message =
      json && typeof json === "object" && "message" in json
        ? String((json as { message: unknown }).message)
        : `epic-wholesale-orders request to ${path} failed (HTTP ${res.status})`;
    throw new WholesaleOrdersApiError(message, res.status);
  }

  return json as T;
}

export type WholesaleLevel = {
  key: string;
  name: string;
  discount: number;
};

export type WholesaleProduct = {
  id: number;
  parent_id: number;
  name: string;
  sku: string;
  /** Null for VIP customers — prices are hidden and set by the seller per order. */
  wholesale_price: number | null;
  base_wholesale_price: number | null;
  wholesale_price_html: string | null;
  regular_price: number | null;
  image_url: string;
  is_variation: boolean;
  stock_status: string;
  stock_quantity: number | null;
};

export type WholesaleLineItem = {
  product_id: number;
  name: string;
  sku: string;
  quantity: number;
  /** Null/'' until the seller prices a VIP order's items. */
  unit_price: number | null;
  line_total: number | null;
};

export type WholesaleOrder = {
  id: number;
  order_number: string;
  date_created: string | null;
  order_status: "pending" | "approved" | "done" | "unapproved" | string;
  payment_status: string;
  level_name: string | null;
  /** True when the order was placed by a VIP customer (recorded without prices). */
  is_vip: boolean;
  /** True once the seller has set a price for every line item. Always true for non-VIP orders. */
  priced: boolean;
  has_invoice: boolean;
  items: WholesaleLineItem[];
  note: string;
  /** Null until a VIP order is priced. */
  total: number | null;
};

type Identity = { sub: string; email: string };

/**
 * Eligible products with wholesale prices for this customer, plus the level
 * those prices were computed for. The plugin returns HTTP 403 when the account
 * isn't whitelisted — callers surface that as the "not available" state rather
 * than an error. `is_vip` is true for VIP customers, who see NO prices here.
 */
export async function listWholesaleProducts(
  { sub, email }: Identity,
): Promise<{ products: WholesaleProduct[]; level: WholesaleLevel; is_vip: boolean }> {
  return pluginFetch<{ products: WholesaleProduct[]; level: WholesaleLevel; is_vip: boolean }>("/products", {
    params: { google_sub: sub, email },
    identity: { sub, email },
  });
}

/** Place a wholesale order. All prices are recomputed server-side by the plugin. */
export async function submitWholesaleOrder(
  { sub, email }: Identity,
  input: { items: { product_id: number; quantity: number }[]; note: string },
): Promise<WholesaleOrder> {
  return pluginFetch<WholesaleOrder>("/orders", {
    method: "POST",
    identity: { sub, email },
    body: { google_sub: sub, email, items: input.items, note: input.note },
  });
}

/** The customer's own wholesale order history. */
export async function listWholesaleOrders({ sub, email }: Identity): Promise<WholesaleOrder[]> {
  const { orders } = await pluginFetch<{ orders: WholesaleOrder[] }>("/orders", {
    params: { google_sub: sub, email },
    identity: { sub, email },
  });
  return orders;
}

/**
 * The order's invoice (uploaded by the seller), returned base64-encoded. The
 * plugin serves it only to the order's owner — the plugin resolves the
 * identity itself, so a leaked URL or another account can't fetch it. Throws
 * WholesaleOrdersApiError (404) when there is no invoice.
 */
export async function getWholesaleInvoice(
  { sub, email }: Identity,
  orderId: number,
): Promise<{ filename: string; mime: string; data_base64: string }> {
  return pluginFetch<{ filename: string; mime: string; data_base64: string }>(
    `/orders/${orderId}/invoice`,
    { params: { google_sub: sub, email }, identity: { sub, email } },
  );
}
