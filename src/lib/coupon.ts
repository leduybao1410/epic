import "server-only";
import { fetchWithRetry } from "@/lib/httpRetry";
import {
  COFFEE_MONTH_COUPON_CODE,
  getCoffeeMonthCouponCode,
  isCoffeeMonthCouponAvailable,
} from "@/lib/coffee-month-campaign";

/**
 * Server-only client for the `epic-advanced-coupons` WordPress plugin's
 * headless quote endpoint (`POST /wp-json/epic/v1/coupon/quote`) — same
 * shape as `pendingOrders.ts`/`woocommerce.ts`.
 *
 * Why this exists: the real checkout never instantiates a WC_Cart and never
 * runs WooCommerce's native checkout form (see the checkout routes below),
 * so none of the plugin's coupon hooks (Buy X Get Y, auto-apply, the
 * first-order/allowlist/schedule restrictions) fire on their own. This
 * endpoint runs the same rules directly against a plain items array
 * instead — see PLAN_HEADLESS_INTEGRATION.md in the plugin's own folder for
 * the full design.
 *
 * Called twice per order in practice: once from the checkout page (via
 * `/api/coupon/quote`, which keeps this file's shared secret server-side)
 * to preview a discount live, and once more from inside the checkout API
 * routes themselves right before an order is actually created — never trust
 * an earlier quote as the final amount, same rule as the ViettelPost shipping fee.
 *
 * Setup: install/update the `epic-advanced-coupons` plugin (v1.2.0+), set a
 * shared secret in **WooCommerce → Coupon Quote API**, and put that same
 * value in `EPIC_COUPON_SHARED_SECRET` here.
 */

const WC_URL = process.env.WC_URL;
const EPIC_COUPON_SHARED_SECRET = process.env.EPIC_COUPON_SHARED_SECRET;

export class CouponQuoteConfigError extends Error {}
export class CouponQuoteApiError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
  ) {
    super(message);
  }
}

function requireConfig() {
  const missing = [!WC_URL && "WC_URL", !EPIC_COUPON_SHARED_SECRET && "EPIC_COUPON_SHARED_SECRET"].filter(
    Boolean,
  );
  if (missing.length) {
    throw new CouponQuoteConfigError(
      `${missing.join(" and ")} must be set (see .env.example) — coupon codes have no way to be validated/priced without the epic-advanced-coupons plugin's quote endpoint.`,
    );
  }
  return { url: WC_URL!.replace(/\/$/, ""), secret: EPIC_COUPON_SHARED_SECRET! };
}

export type CouponQuoteItem = {
  product_id: number;
  variation_id?: number;
  quantity: number;
  /** VND, trusted from the caller — same trust boundary already used for ViettelPost's insuranceValue. Always call this with server-resolved prices (resolveCartLines()), never client-supplied ones. */
  unit_price: number;
};

export type AppliedCoupon = {
  code: string;
  /** WooCommerce's native discount_type (percent/fixed_cart/fixed_product/percent_product), or "bxgy" when this coupon's Buy-X-Get-Y rule contributed (can combine with a native discount on the same coupon). */
  discountType: string | null;
  /**
   * The native-discount-type portion, VND, already rounded. When applying
   * this coupon to a real order, send `{ code }` in `coupon_lines` and let
   * WooCommerce compute (and enforce) this amount itself — never send it
   * explicitly. This field is for display/total-preview purposes only.
   */
  nativeDiscountAmount: number;
  /**
   * The Buy-X-Get-Y portion, VND, already rounded. WooCommerce has no native
   * concept of this — send it as an explicit negative `fee_lines` entry
   * (`{ name, total: String(-bxgyDiscountAmount) }`) when creating the order.
   */
  bxgyDiscountAmount: number;
  /** nativeDiscountAmount + bxgyDiscountAmount — what to subtract for display/QR/COD totals. */
  discountAmount: number;
  freeShipping: boolean;
  /** True when this coupon was found via the auto-apply lookup rather than typed by the customer. */
  autoApplied: boolean;
};

export type CouponQuoteResult = {
  /** False only when a customer-typed `code` was rejected and nothing else applied — see the JSDoc on the plugin's handle_quote() for the exact semantics. */
  valid: boolean;
  /** Human-readable reason when a typed code didn't apply (e.g. expired, first-order-only). Null when there's nothing to report. */
  message: string | null;
  /** Every coupon actually contributing a discount — usually 0 or 1 entries, but auto-apply coupons can stack with each other and with a typed code. */
  items: AppliedCoupon[];
  /** Sum of every applied coupon's discountAmount — subtract this from the subtotal. */
  discountAmount: number;
  /** True if any applied coupon grants free shipping. */
  freeShipping: boolean;
};

export async function quoteCoupon(input: {
  code?: string;
  email?: string;
  phone?: string;
  items: CouponQuoteItem[];
}): Promise<CouponQuoteResult> {
  const { url, secret } = requireConfig();
  const typedCode = input.code?.trim();
  const autoCampaignCode = !typedCode ? getCoffeeMonthCouponCode() : null;
  if (typedCode && !isCoffeeMonthCouponAvailable(typedCode)) {
    return {
      valid: false,
      message: "The FREESHIP offer is not currently available.",
      items: [],
      discountAmount: 0,
      freeShipping: false,
    };
  }

  let res: Response;
  try {
    res = await fetchWithRetry(`${url}/wp-json/epic/v1/coupon/quote`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Epic-Secret": secret,
      },
      body: JSON.stringify({ ...input, code: typedCode || autoCampaignCode || undefined }),
      cache: "no-store",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown network error";
    throw new CouponQuoteApiError(`Could not reach the epic-advanced-coupons quote endpoint: ${message}`);
  }

  const json = await res.json().catch(() => null);

  if (!res.ok) {
    const message =
      json && typeof json === "object" && "message" in json
        ? String((json as { message: unknown }).message)
        : `Coupon quote request failed (HTTP ${res.status})`;
    throw new CouponQuoteApiError(message, res.status);
  }

  const quote = json as CouponQuoteResult;
  if (!getCoffeeMonthCouponCode()) {
    quote.items = quote.items.filter(
      (item) => item.code.trim().toUpperCase() !== COFFEE_MONTH_COUPON_CODE,
    );
    quote.discountAmount = quote.items.reduce((sum, item) => sum + item.discountAmount, 0);
    quote.freeShipping = quote.items.some((item) => item.freeShipping);
  }
  if (autoCampaignCode) {
    for (const item of quote.items) {
      if (item.code.trim().toUpperCase() === COFFEE_MONTH_COUPON_CODE) {
        item.autoApplied = true;
      }
    }
  }
  return quote;
}

/**
 * Builds the `coupon_lines` array for `createOrder()` (see
 * `CreateWcOrderInput` in `lib/woocommerce.ts`) from a quote result — one
 * entry per applied coupon, regardless of whether it also carries a BxGy
 * portion. Always send this alongside the coupon (even if its
 * nativeDiscountAmount is 0, e.g. a restrictions-or-BxGy-only coupon with no
 * native discount configured) so WooCommerce still records real usage
 * (usage-limit consumption, the Redemptions report) against it.
 */
export function couponLinesFromQuote(quote: CouponQuoteResult): { code: string }[] {
  return quote.items.map((item) => ({ code: item.code }));
}

/**
 * Builds the `fee_lines` array for `createOrder()` from a quote result —
 * one negative fee line per coupon that has a nonzero Buy-X-Get-Y portion.
 * The native-discount portion is deliberately NOT included here — that's
 * WooCommerce's own job once `coupon_lines` (above) applies the code for
 * real. See the JSDoc on `AppliedCoupon` above for why these two are split.
 */
export function feeLinesFromQuote(quote: CouponQuoteResult): { name: string; total: string }[] {
  return quote.items
    .filter((item) => item.bxgyDiscountAmount > 0)
    .map((item) => ({
      name: `${item.code} discount (Buy X Get Y)`,
      total: String(-Math.round(item.bxgyDiscountAmount)),
    }));
}
