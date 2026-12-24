import "server-only";
import { fetchWithRetry } from "@/lib/httpRetry";
import { identityHeader } from "@/lib/epicIdentity";

/**
 * Server-only client for the epic-account-linking WordPress plugin's REST
 * routes — the account/order-history backend for the headless account area.
 * Same thin-fetch pattern as `pendingOrders.ts`: a shared secret in the
 * `X-Epic-Secret` header authenticates the site to the plugin; the plugin
 * never trusts a client-supplied identity, only the `google_sub` this file's
 * callers pass from a verified session.
 *
 * Setup: install & activate the `epic-account-linking` plugin (or the EPIC
 * WooCommerce Suite bundle), set a shared secret in **WooCommerce → Account
 * Linking**, and put that same value in `EPIC_ACCOUNT_SHARED_SECRET` here.
 */

const WC_URL = process.env.WC_URL;
const EPIC_ACCOUNT_SHARED_SECRET = process.env.EPIC_ACCOUNT_SHARED_SECRET;

export class AccountApiConfigError extends Error {}
export class AccountApiError extends Error {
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
    !EPIC_ACCOUNT_SHARED_SECRET && "EPIC_ACCOUNT_SHARED_SECRET",
  ].filter(Boolean);
  if (missing.length) {
    throw new AccountApiConfigError(
      `${missing.join(" and ")} must be set (see .env.example) — the account area has nowhere to read order history without the epic-account-linking plugin.`,
    );
  }
  return { url: WC_URL!.replace(/\/$/, ""), secret: EPIC_ACCOUNT_SHARED_SECRET! };
}

async function pluginFetch<T>(
  path: string,
  options: {
    method?: "GET" | "POST";
    body?: unknown;
    identity?: { sub: string; email: string };
  } = {},
): Promise<T> {
  const { url, secret } = requireConfig();

  let res: Response;
  try {
    res = await fetchWithRetry(`${url}/wp-json/epic-account-linking/v1${path}`, {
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
    throw new AccountApiError(
      `Could not reach the epic-account-linking WordPress plugin (${path}): ${message}`,
    );
  }

  const json = await res.json().catch(() => null);

  if (!res.ok) {
    const message =
      json && typeof json === "object" && "message" in json
        ? String((json as { message: unknown }).message)
        : `epic-account-linking request to ${path} failed (HTTP ${res.status})`;
    throw new AccountApiError(message, res.status);
  }

  return json as T;
}

export type GoogleProfile = {
  sub: string;
  email: string;
  name: string;
  picture: string | null;
};

export type AccountUpsert = {
  account_id: number;
  google_sub: string;
  email: string;
  display_name: string;
  picture_url: string;
  wc_customer_id: number;
  is_new: boolean;
  linked_order_count: number;
};

/** Order status + shipping info — the list-item payload. Mirrors the epic-order-codes lookup shape. */
export type OrderSummary = {
  order_id: number;
  order_number: string;
  status: string;
  date_created: string | null;
  is_paid: boolean;
  payment_method_title: string;
  cod_amount: number;
  tracking_code: string | null;
  tracking_url: string | null;
  expected_delivery: string | null;
  total: number;
  currency: string;
};

export type OrderLineItem = {
  name: string;
  quantity: number;
  total: string;
  meta: { key: string; value: string }[];
};

/** Full order detail — summary plus line items, addresses and totals. */
export type OrderDetail = OrderSummary & {
  line_items: OrderLineItem[];
  subtotal: number;
  shipping_total: number;
  vat_rate?: number | null;
  vat_base?: number | null;
  vat_amount?: number | null;
  discount_total: number;
  shipping_method_title: string;
  customer_note: string;
  billing: {
    first_name: string;
    phone: string;
    email: string;
    address_1: string;
    address_2: string;
    city: string;
    state: string;
    country: string;
  };
  shipping: {
    first_name: string;
    phone: string;
    address_1: string;
    address_2: string;
    city: string;
    state: string;
    country: string;
  };
};

export type ClaimResult =
  | { status: "linked"; order: OrderSummary }
  | { status: "already_linked"; order: OrderSummary };

/**
 * Upsert the account for a verified Google sign-in. The plugin also creates a
 * WooCommerce customer (best-effort) and auto-links every order whose billing
 * email matches, returning how many were newly linked.
 */
export async function upsertAccount(profile: GoogleProfile): Promise<AccountUpsert> {
  return pluginFetch<AccountUpsert>("/accounts", {
    method: "POST",
    identity: { sub: profile.sub, email: profile.email },
    body: {
      google_sub: profile.sub,
      email: profile.email,
      name: profile.name,
      picture_url: profile.picture ?? "",
    },
  });
}

export function listOrders(googleSub: string): Promise<{ orders: OrderSummary[] }> {
  return pluginFetch<{ orders: OrderSummary[] }>(
    `/accounts/${encodeURIComponent(googleSub)}/orders`,
    { identity: { sub: googleSub, email: "" } },
  );
}

export function getOrder(googleSub: string, orderId: number): Promise<OrderDetail> {
  return pluginFetch<OrderDetail>(`/accounts/${encodeURIComponent(googleSub)}/orders/${orderId}`, {
    identity: { sub: googleSub, email: "" },
  });
}

export function claimOrder(
  googleSub: string,
  input: { orderCode: string; email?: string; phone?: string },
): Promise<ClaimResult> {
  return pluginFetch<ClaimResult>(`/accounts/${encodeURIComponent(googleSub)}/links`, {
    method: "POST",
    identity: { sub: googleSub, email: "" },
    body: {
      order_code: input.orderCode,
      email: input.email,
      phone: input.phone,
    },
  });
}
