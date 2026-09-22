import "server-only";
import { fetchWithRetry } from "@/lib/httpRetry";
import { DEFAULT_FREE_SHIPPING_MIN_SUBTOTAL } from "@/lib/cart";

/**
 * Server-only client for the WooCommerce REST API (v3), used purely as an
 * order/customer datastore. The product catalog stays in `src/lib/data.ts` —
 * this file never reads or writes WooCommerce products.
 *
 * Auth: HTTPS Basic Auth with the store's REST API consumer key/secret.
 * This only works because these calls run server-side (Route Handlers);
 * the credentials must never be sent to the browser.
 */

const WC_URL = process.env.WC_URL;
const WC_CONSUMER_KEY = process.env.WC_CONSUMER_KEY;
const WC_CONSUMER_SECRET = process.env.WC_CONSUMER_SECRET;

export class WooCommerceConfigError extends Error {}
export class WooCommerceApiError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

function requireConfig() {
  if (!WC_URL || !WC_CONSUMER_KEY || !WC_CONSUMER_SECRET) {
    throw new WooCommerceConfigError(
      "WC_URL, WC_CONSUMER_KEY and WC_CONSUMER_SECRET must be set (see .env.example).",
    );
  }
  return { url: WC_URL.replace(/\/$/, ""), key: WC_CONSUMER_KEY, secret: WC_CONSUMER_SECRET };
}

async function wcFetch<T>(
  path: string,
  options: {
    method?: "GET" | "POST" | "PUT";
    body?: unknown;
    /**
     * Seconds Next.js may serve a cached response for this call (via
     * `next: { revalidate }`) instead of hitting WooCommerce every time.
     * Omit for the default `cache: "no-store"` every other caller here
     * relies on (orders/notes must never be stale) — only pass this for
     * reads of rarely-changing, admin-configured values, e.g.
     * `getFreeShippingMinSubtotal()` below.
     */
    revalidateSeconds?: number;
  } = {},
): Promise<T> {
  const { url, key, secret } = requireConfig();
  const auth = Buffer.from(`${key}:${secret}`).toString("base64");

  let res: Response;
  try {
    res = await fetchWithRetry(`${url}/wp-json/wc/v3${path}`, {
      method: options.method ?? "GET",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Basic ${auth}`,
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      ...(options.revalidateSeconds
        ? { next: { revalidate: options.revalidateSeconds } }
        : { cache: "no-store" }),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown network error";
    throw new WooCommerceApiError(`Could not reach WooCommerce (${path}): ${message}`, undefined, err);
  }

  const json = await res.json().catch(() => null);

  if (!res.ok) {
    throw new WooCommerceApiError(
      (json && typeof json === "object" && "message" in json
        ? String((json as { message: unknown }).message)
        : undefined) ?? `WooCommerce request to ${path} failed (HTTP ${res.status})`,
      res.status,
      json,
    );
  }

  return json as T;
}

export type WcLineItem = {
  /**
   * WooCommerce's numeric product ID. Required so the created order line
   * links back to the actual product record — without it, WooCommerce
   * stores the line as a free-text item with no product association, which
   * silently breaks stock decrement and per-product sales reporting.
   */
  product_id: number;
  /** Set only when this line is a real WooCommerce pack-size variation (see PackVariation in src/lib/data.ts) — ties the order line to that exact variation's own price/weight/SKU record, same as any variable-product order. Omitted for a plain Simple product line. */
  variation_id?: number;
  name: string;
  quantity: number;
  /** Line total in VND, as a string (WooCommerce convention). */
  total: string;
  /**
   * Per-line-item meta, e.g. the customer's grind/brew-method preference
   * (see resolveCartLines's `grindLabel` in src/lib/cart.ts). Not
   * underscore-prefixed, so WooCommerce shows it in the order's line-item
   * table in both wp-admin and the customer-facing order emails/pages —
   * deliberately visible to staff preparing the order, not hidden meta.
   */
  meta_data?: WcMetaEntry[];
};

export type WcAddress = {
  first_name: string;
  phone: string;
  address_1: string;
  /** ViettelPost ward name */
  address_2?: string;
  city: string; // ViettelPost ward name (post-merger 2-tier address has no district)
  state: string; // ViettelPost province name
  country: "VN";
};

export type WcMetaEntry = { key: string; value: string };

/**
 * Which payment method this order was placed with. Defaults to COD (the
 * site's original/only flow) so existing callers of `createOrder` don't need
 * to change. A prepaid gateway (e.g. SePay) passes its own id/title and
 * `setPaid: true` — WooCommerce records `date_paid` and reports it correctly
 * in payment-method breakdowns instead of everything looking like COD.
 */
export type WcPaymentMethod = {
  id: string;
  title: string;
  /** True once funds have actually been received (never true for COD at creation time). */
  setPaid: boolean;
};

const COD_PAYMENT_METHOD: WcPaymentMethod = {
  id: "cod",
  title: "Thanh toán khi nhận hàng (COD)",
  setPaid: false,
};

/**
 * A real WooCommerce coupon applied by code — sent as `coupon_lines` on
 * order creation, which WooCommerce validates and prices itself (via
 * WC_Discounts, same native math/restrictions used everywhere else in
 * WooCommerce) rather than trusting a client-supplied amount. This is what
 * makes native discount types (percent/fixed_cart/fixed_product) and the
 * epic-advanced-coupons restrictions (first-order-only, allowlist,
 * schedule) actually apply for real, not just get quoted — see
 * `src/lib/coupon.ts` and PLAN_HEADLESS_INTEGRATION.md in the plugin's own
 * folder. Only send a code here once `quoteCoupon()` has confirmed it's
 * valid — a bad code here fails the whole order-creation request.
 */
export type WcCouponLine = { code: string };

/**
 * A Buy-X-Get-Y (or any other non-native) coupon discount, sent as a
 * negative `fee_lines` entry — WooCommerce's `coupon_lines` mechanism only
 * understands its own native discount types, so a partial-quantity bundle
 * discount has no coupon_lines representation. This mirrors exactly what
 * the plugin's own (WC_Cart-only, inert on this headless site)
 * `Epic_Adv_Coupons_Bxgy::apply_fees()` would have done via `$cart->add_fee()`.
 */
export type WcFeeLine = { name: string; total: string };

export type CreateWcOrderInput = {
  lineItems: WcLineItem[];
  shippingFee: number;
  billing: WcAddress & { email?: string };
  shipping: WcAddress;
  /**
   * WooCommerce customer id (WP user id) to attach the order to — set when
   * the customer is signed in, so the order is both in the epic-order-links
   * table (via email auto-link) AND carries a native WooCommerce customer.
   * Omitted (guest) for anonymous checkouts.
   */
  customerId?: number;
  /** Private note visible only in wp-admin, e.g. ViettelPost address details for debugging. */
  customerNote?: string;
  internalNote: string;
  /** Defaults to COD, unpaid — pass an explicit prepaid method (e.g. SePay) to override. */
  paymentMethod?: WcPaymentMethod;
  /** Order status on creation. Defaults to "processing" (matches the existing COD flow). */
  status?: string;
  /** Arbitrary order meta to attach at creation time (e.g. SePay order/reference codes). */
  metaData?: WcMetaEntry[];
  /** Native-discount-type coupon(s) to apply — see WcCouponLine above. */
  couponLines?: WcCouponLine[];
  /** Non-native discounts (currently just Buy X Get Y) — see WcFeeLine above. */
  feeLines?: WcFeeLine[];
};

export type WcOrder = {
  id: number;
  number: string;
  status: string;
};

export function createOrder(input: CreateWcOrderInput) {
  const paymentMethod = input.paymentMethod ?? COD_PAYMENT_METHOD;
  return wcFetch<WcOrder>("/orders", {
    method: "POST",
    body: {
      payment_method: paymentMethod.id,
      payment_method_title: paymentMethod.title,
      status: input.status ?? "processing",
      set_paid: paymentMethod.setPaid,
      ...(input.customerId ? { customer_id: input.customerId } : {}),
      billing: input.billing,
      shipping: input.shipping,
      line_items: input.lineItems,
      shipping_lines: [
        {
          method_id: "viettelpost",
          method_title: "ViettelPost",
          total: String(Math.round(input.shippingFee)),
        },
      ],
      coupon_lines: input.couponLines,
      fee_lines: input.feeLines,
      customer_note: input.customerNote,
      meta_data: input.metaData,
    },
  }).then(async (order) => {
    // Order note is a separate endpoint; failures here shouldn't block the
    // order itself, so this is best-effort.
    try {
      await wcFetch(`/orders/${order.id}/notes`, {
        method: "POST",
        body: { note: input.internalNote, customer_note: false },
      });
    } catch {
      // best-effort only
    }
    return order;
  });
}

export function attachShipmentToOrder(
  orderId: number,
  vtpOrderNumber: string,
  expectedDeliveryTime?: string,
) {
  return wcFetch<WcOrder>(`/orders/${orderId}`, {
    method: "PUT",
    body: {
      meta_data: [
        { key: "_vtp_order_number", value: vtpOrderNumber },
        { key: "_vtp_expected_delivery", value: expectedDeliveryTime ?? "" },
      ],
    },
  });
}

/**
 * Reads the free-shipping minimum order subtotal from WooCommerce → Settings
 * → ViettelPost Shipping → "Free shipping minimum order amount" (added by
 * the `epic-viettelpost-shipping` plugin as setting id
 * `epic_vtp_free_shipping_min_subtotal` in the `epic_vtp_shipping` settings
 * group) via WooCommerce's own Settings REST endpoint. This is what makes
 * the threshold admin-editable without a site deploy: an admin changes the
 * number in wp-admin, and the next checkout — once the short cache below
 * expires — picks it up automatically.
 *
 * Cached ~2 minutes (rather than `no-store` like every other call in this
 * file) — this value changes rarely, and re-fetching it on every single
 * checkout/fee-preview request would add a WooCommerce round trip to the
 * customer's hot path for no real benefit. Falls back to
 * `DEFAULT_FREE_SHIPPING_MIN_SUBTOTAL` on ANY failure (missing plugin,
 * network error, WooCommerce down, unexpected response shape) — a
 * mis-configured or temporarily unreachable setting should never block
 * checkout or silently disable the promotion; it should just fall back to
 * the last-known-good default.
 */
export async function getFreeShippingMinSubtotal(): Promise<number> {
  try {
    const setting = await wcFetch<{ value?: unknown }>(
      "/settings/epic_vtp_shipping/epic_vtp_free_shipping_min_subtotal",
      { revalidateSeconds: 120 },
    );
    const parsed = Number(setting?.value);
    if (Number.isFinite(parsed) && parsed >= 0) {
      return parsed;
    }
  } catch {
    // Missing plugin/setting, network error, WooCommerce down, etc. — fall
    // through to the default below rather than let this block checkout.
  }
  return DEFAULT_FREE_SHIPPING_MIN_SUBTOTAL;
}

/** Marks an order as needing manual follow-up when ViettelPost shipment creation fails. */
export function flagOrderForManualShipping(orderId: number, reason: string) {
  return wcFetch<WcOrder>(`/orders/${orderId}`, {
    method: "PUT",
    body: { status: "on-hold" },
  }).then(async (order) => {
    try {
      await wcFetch(`/orders/${orderId}/notes`, {
        method: "POST",
        body: {
          note: `ViettelPost shipment creation failed — needs manual booking. Reason: ${reason}`,
          customer_note: false,
        },
      });
    } catch {
      // best-effort only
    }
    return order;
  });
}
