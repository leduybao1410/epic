import "server-only";
import { fetchWithRetry } from "@/lib/httpRetry";
import type { CampaignAttribution } from "@/lib/attribution";
import type { PromotionExposure } from "@/lib/promotion";

/**
 * Holds SePay checkout state that must NOT become a WooCommerce order until
 * the payment webhook confirms the transfer actually landed. The site is
 * deployed as Next.js serverless functions (no long-lived process, no local
 * DB), so this needs somewhere else to live — rather than pull in a third
 * party store, it's backed by a small custom table on the existing
 * WordPress/WooCommerce site (see `wordpress-plugins/epic-payment-store`),
 * reached over a couple of custom REST routes that plugin registers. No new
 * infrastructure to provision, no new npm dependency — this file is a thin
 * `fetch` wrapper, same shape as `woocommerce.ts`.
 *
 * This plugin is payment-provider-agnostic by design (it never does anything
 * VietQR- or SePay-specific — it's just a pending/completed handoff store),
 * which is what let this file switch from VietQR to SePay without the
 * plugin itself changing shape, only its name.
 *
 * Setup: install & activate the `epic-payment-store` plugin, set a shared
 * secret in **WooCommerce → Settings → Payment Store**, and put that same
 * value in `EPIC_PAYMENT_SHARED_SECRET` here.
 *
 * Two record types, both keyed by the SePay-order `orderId`:
 *  - "pending" — everything needed to create the WooCommerce order once
 *    paid (cart, address, computed totals). Written at checkout, read
 *    exactly once via an atomic claim by the webhook — the plugin's claim
 *    endpoint does `UPDATE ... SET status='claimed' WHERE status='pending'`
 *    and only returns the payload if that update actually changed a row, so
 *    a duplicate/retried webhook call naturally gets nothing back and can't
 *    double-create the order.
 *  - "completed" — written by the webhook after it successfully creates the
 *    order, so the checkout page's polling loop has something to read.
 */

const WC_URL = process.env.WC_URL;
const EPIC_PAYMENT_SHARED_SECRET = process.env.EPIC_PAYMENT_SHARED_SECRET;

export class PendingOrderStoreConfigError extends Error {}
export class PendingOrderStoreApiError extends Error {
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
    !EPIC_PAYMENT_SHARED_SECRET && "EPIC_PAYMENT_SHARED_SECRET",
  ].filter(Boolean);
  if (missing.length) {
    throw new PendingOrderStoreConfigError(
      `${missing.join(" and ")} must be set (see .env.example) — SePay checkout has nowhere to hold pending orders until payment confirms without the epic-payment-store plugin.`,
    );
  }
  return { url: WC_URL!.replace(/\/$/, ""), secret: EPIC_PAYMENT_SHARED_SECRET! };
}

async function pluginFetch<T>(
  path: string,
  options: {
    method?: "GET" | "POST";
    body?: unknown;
    /**
     * Only true for lookups where "not found" is a legitimate, expected
     * outcome (expired/unclaimed/unknown order id) — NOT for writes. If a
     * write 404s, that means the plugin isn't installed/activated or its
     * REST routes never got registered, and silently swallowing that would
     * make checkout "succeed" with a QR that has no pending record behind
     * it, guaranteed to show as expired the moment anyone polls status.
     */
    notFoundIsNull?: boolean;
  } = {},
): Promise<T | null> {
  const { url, secret } = requireConfig();

  let res: Response;
  try {
    res = await fetchWithRetry(`${url}/wp-json/epic-payment/v1${path}`, {
      method: options.method ?? "GET",
      headers: {
        "Content-Type": "application/json",
        "X-Epic-Secret": secret,
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      cache: "no-store",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown network error";
    throw new PendingOrderStoreApiError(
      `Could not reach the epic-payment-store WordPress plugin (${path}): ${message}`,
    );
  }

  if (res.status === 404 && options.notFoundIsNull) return null;

  const json = await res.json().catch(() => null);

  if (!res.ok) {
    const message =
      json && typeof json === "object" && "message" in json
        ? String((json as { message: unknown }).message)
        : `epic-payment-store request to ${path} failed (HTTP ${res.status})`;
    throw new PendingOrderStoreApiError(message, res.status);
  }

  return json as T;
}

/** How long a generated QR stays valid before the customer must restart checkout. */
export const PENDING_ORDER_TTL_SECONDS = 15 * 60;
/** Keep IPN reconciliation data after the customer-facing QR timer ends. */
export const PENDING_ORDER_RETENTION_SECONDS = 48 * 60 * 60;

export type PendingOrderLineItem = {
  product_id: number;
  /** Set only when this line resolved to a real WooCommerce pack-size variation — see WcLineItem['variation_id'] in src/lib/woocommerce.ts. */
  variation_id?: number;
  name: string;
  quantity: number;
  total: string;
  /** Mirrors WcLineItem['meta_data'] in src/lib/woocommerce.ts — carried
   *  through unchanged from checkout to the order the webhook creates. */
  meta_data?: { key: string; value: string }[];
};

export type PendingOrderAddress = {
  first_name: string;
  phone: string;
  address_1: string;
  address_2?: string;
  city: string;
  state: string;
  country: "VN";
};

/**
 * A coupon quote frozen into the pending order at QR-generation time (see
 * `couponLinesFromQuote()`/`feeLinesFromQuote()` in `lib/coupon.ts`). The
 * webhook passes `couponLines`/`feeLines` straight through to `createOrder()`
 * unchanged — it does NOT re-quote against live state (a coupon's usage
 * limit could be hit by someone else between QR generation and payment).
 * This is the same tradeoff already accepted for `subtotal`/`shippingFee`
 * being frozen too, and it's why `amount` (the QR total, checked against the
 * real bank transfer in the webhook's amount-mismatch guard) already has
 * the discount baked in — nothing about that guard needed to change.
 */
export type PendingOrderCoupon = {
  couponLines: { code: string }[];
  feeLines: { name: string; total: string }[];
  discountAmount: number;
  codes: string[];
};

/** Everything the webhook needs to create the WooCommerce order + ViettelPost shipment, captured at checkout time. */
export type PendingOrder = {
  orderId: string;
  amount: number;
  /** Actual VAT rate frozen with the quote (8% before the 2027 cutoff, 10% from then). Legacy records without this field are treated as 8% when vat fields exist. */
  vatRate?: number;
  vatBase?: number;
  vatAmount?: number;
  invoice?: import("@/lib/retail-vat").InvoiceDetails;
  /** Storefront locale frozen with the quote for SePay return URLs/records. */
  locale?: string;
  subtotal: number;
  shippingFee: number;
  /**
   * The real ViettelPost-quoted fee before any free-shipping waiver, kept
   * only so the webhook's order note has it for staff reference. Optional so a
   * pending record written just before a deploy (during the TTL window)
   * that predates this field doesn't break parsing.
   */
  realShippingFee?: number;
  /** Itemized ViettelPost quote (main freight, fuel surcharge, VAT) captured
   *  at checkout for staff cost reporting. `total` equals `realShippingFee`. */
  shippingBreakdown?: { base: number; fuel: number; vat: number; total: number };
  /** ViettelPost main-service code the quote used. */
  shippingService?: string;
  /** Optional so a pending record written before this field existed still parses. */
  coupon?: PendingOrderCoupon;
  /** Sanitized UTM attribution captured before redirecting to SePay. */
  attribution?: CampaignAttribution;
  /** Last promotion seen before checkout (sanitized; see src/lib/promotion.ts). */
  promotion?: PromotionExposure;
  /** Anonymous PostHog distinct id, only when analytics was consented. */
  analyticsId?: string;
  lineItems: PendingOrderLineItem[];
  billing: PendingOrderAddress & { email?: string };
  shipping: PendingOrderAddress;
  /** WooCommerce customer id to attach when the webhook creates the order —
   *  set when the customer was signed in at checkout. Optional for legacy
   *  pending records written before accounts existed. */
  customerId?: number;
  /**
   * Optional customer delivery note, sanitized at checkout. Passed to the
   * WooCommerce order's native `customer_note` when the webhook creates it.
   * Optional so a pending record written before this field existed still
   * parses.
   */
  customerNote?: string;
  /** Receiver details staff use to book the ViettelPost shipment from wp-admin. */
  vtp: {
    receiverProvinceName: string;
    receiverAddress: string;
    items: { name: string; quantity: number; weightGrams: number }[];
  };
  createdAt: number;
};

export async function putPendingOrder(order: PendingOrder): Promise<void> {
  await pluginFetch("/pending", {
    method: "POST",
    body: {
      order_id: order.orderId,
      amount: order.amount,
      ttl_seconds: PENDING_ORDER_RETENTION_SECONDS,
      payload: order,
    },
  });
}

/** Read-only lookup, does not consume the record. Useful for debugging/admin only. */
export function peekPendingOrder(orderId: string) {
  return pluginFetch<PendingOrder>(`/pending/${encodeURIComponent(orderId)}`, {
    notFoundIsNull: true,
  });
}

/**
 * Atomically claims-and-removes the pending order (server-side `UPDATE ...
 * WHERE status = 'pending'`, single-row). The FIRST webhook call for a given
 * orderId gets the payload back; any duplicate/retried delivery gets `null`
 * — that's the whole idempotency mechanism, no extra flag needed on our end.
 */
export function claimPendingOrder(orderId: string) {
  return pluginFetch<PendingOrder>(`/pending/${encodeURIComponent(orderId)}/claim`, {
    method: "POST",
    notFoundIsNull: true,
  });
}

export type CompletedOrder =
  | {
      status: "paid";
      orderNumber: string;
      trackingCode: string | null;
      eta: string | null;
      subtotal: number;
      shippingFee: number;
      discountAmount?: number;
      vatRate?: number;
      vatBase?: number;
      vatAmount?: number;
      total: number;
      /** Server order creation time used for a stable Google review ETA. */
      confirmedAt?: string;
      warning?: string;
    }
  | {
      status: "failed";
      reason: string;
      reasonCode?: "campaign_payment_after_cutoff" | "campaign_payment_time_unverifiable";
    }
  | {
      /**
       * SePay captured money at an old 8% gateway quote across the VAT
       * cutoff (or without a verifiable transaction date). No WooCommerce
       * order is created and nothing is repriced automatically: this is
       * recorded durably for accounting/staff review, and the public status
       * page must show this state instead of inviting a second payment.
       */
      status: "paid_needs_review";
      reason: string;
      reasonCode:
        | "vat_payment_after_cutoff"
        | "vat_payment_time_unverifiable";
      paymentRef: string;
      transactionDate: string | null;
      amount: number;
      vatRate?: number;
      vatBase?: number;
      /** Durable bell for accounting (the payment-store backend persists this). */
      needsAccountingReview?: boolean;
      createdAt?: string;
    };

export async function putCompletedOrder(orderId: string, result: CompletedOrder): Promise<void> {
  await pluginFetch(`/completed/${encodeURIComponent(orderId)}`, {
    method: "POST",
    body: result,
  });
}

export function getCompletedOrder(orderId: string) {
  return pluginFetch<CompletedOrder>(`/completed/${encodeURIComponent(orderId)}`, {
    notFoundIsNull: true,
  });
}
