import { recordStorefrontVisit, withWordPressFlow } from "@/lib/wordpress-traffic";
import { NextResponse } from "next/server";
import { calculateFee, VtpApiError, VtpConfigError } from "@/lib/viettelpost";
import {
  cartSubtotal,
  cartWeightGrams,
  isBulkFreeShippingEligible,
  InvalidCartError,
  resolveCartLines,
  type CartLine,
} from "@/lib/cart";
import {
  formatDeliveryAddress,
  InvalidAddressError,
  normalizeCheckoutAddress,
  UnresolvableAddressError,
} from "@/lib/viettelpost-address";
import { COFFEE_MONTH_COUPON_CODE, isCoffeeMonthCampaignActive } from "@/lib/coffee-month-campaign";
import { CouponQuoteApiError, CouponQuoteConfigError, quoteCoupon } from "@/lib/coupon";
import { ProductsUnavailableError } from "@/lib/products";
import { resolveRetailVat } from "@/lib/retail-vat";

type FeeRequestBody = {
  /** Post-merger (2-tier) structure — the government's province/ward codes + names. */
  newProvinceCode?: string;
  newProvinceName?: string;
  newWardCode?: string;
  newWardName?: string;
  streetAddress?: string;
  items: CartLine[];
  /**
   * Checkout payment method. COD collects the goods value on delivery, and
   * ViettelPost excludes some cheap services from COD parcels, so the quote
   * must use the same collection amount the booking will use. Defaults to
   * "cod" because that is the storefront's default.
   */
  paymentMethod?: "cod" | "sepay";
  /**
   * The code the customer applied at checkout, if any. A coupon with
   * WooCommerce's "free shipping" flag waives the fee here too, so the
   * previewed total matches what /api/checkout actually charges.
   */
  couponCode?: string;
  /** Optional contact details let server-side coupon auto-apply match the final checkout quote. */
  email?: string;
  phone?: string;
};

export async function POST(request: Request) {
  recordStorefrontVisit("shipping", false);
  return withWordPressFlow("shipping", () => handlePost(request));
}

async function handlePost(request: Request) {
  let body: FeeRequestBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  try {
    // The customer's 2-tier address; ViettelPost's address-detail (NLP) fee API
    // needs only the resolved province name + the full free-text address.
    const address = await normalizeCheckoutAddress(body);

    const lines = await resolveCartLines(body.items);
    const subtotal = cartSubtotal(lines);
    const weightGrams = cartWeightGrams(lines);
    const standardFreeShipping = isBulkFreeShippingEligible(weightGrams);
    let couponFreeShipping = false;
    let discountAmount = 0;
    const campaignActive = isCoffeeMonthCampaignActive();
    const shouldQuoteCoupon = campaignActive || !!body.couponCode || !!body.email || !!body.phone;
    if (shouldQuoteCoupon) {
      let coupon: Awaited<ReturnType<typeof quoteCoupon>>;
      try {
        coupon = await quoteCoupon({
          code: body.couponCode,
          email: body.email,
          phone: body.phone,
          items: lines.map((line) => ({
            product_id: line.bean.id,
            variation_id: line.variationId,
            quantity: line.quantity,
            unit_price: line.unitPrice,
          })),
        });
      } catch (err) {
        if (!body.couponCode && !campaignActive && (err instanceof CouponQuoteConfigError || err instanceof CouponQuoteApiError)) {
          console.error("[shipping fee] coupon quote failed with no code typed — proceeding without a discount", err);
          coupon = { valid: true, message: null, items: [], discountAmount: 0, freeShipping: false };
        } else {
          throw err;
        }
      }
      if (body.couponCode && !coupon.valid) {
        return NextResponse.json(
          { error: coupon.message ?? "This coupon code is not valid." },
          { status: 400 },
        );
      }
      couponFreeShipping = coupon.valid && coupon.freeShipping;
      discountAmount = coupon.valid ? coupon.discountAmount : 0;
      // The campaign guard stays the same as /api/checkout: while the Coffee
      // Month offer runs, a quote that didn't land the FREESHIP coupon is a
      // failure, not a fee the customer should pay.
      if (campaignActive) {
        const campaignApplied = coupon.items.some(
          (item) => item.code.trim().toUpperCase() === COFFEE_MONTH_COUPON_CODE,
        );
        if (!campaignApplied) {
          return NextResponse.json(
            { error: "The FREESHIP offer could not be applied. Please try again shortly." },
            { status: 503 },
          );
        }
      }
    }
    const freeShipping = standardFreeShipping || couponFreeShipping;

    // A cart that already qualifies for free shipping by weight (a bulk/
    // wholesale order — see FREE_SHIPPING_MIN_WEIGHT_GRAMS) never needs a
    // real ViettelPost quote for this PREVIEW endpoint: skip the call entirely
    // so a heavy cart's weight doesn't have to survive ViettelPost's standard
    // parcel-size limits just to show a $0 fee the customer won't be charged
    // anyway.
    let shippingFee = 0;
    let shippingBreakdown: { base: number; fuel: number; vat: number; total: number } | undefined;
    if (!freeShipping) {
      const fee = await calculateFee({
        receiverProvinceName: address.provinceName,
        receiverAddress: formatDeliveryAddress(address),
        insuranceValue: subtotal,
        // COD parcels collect the goods value; ViettelPost excludes some
        // cheap services for them, so quote with the real collection amount.
        moneyCollection: body.paymentMethod === "sepay" ? 0 : subtotal,
        items: lines.map((l) => ({
          name: l.bean.name,
          quantity: l.quantity,
          weightGrams: l.unitWeightGrams,
        })),
      });
      shippingFee = fee.total;
      shippingBreakdown = fee.breakdown;
    }

    // The quote is the single authoritative source for the VAT rate/base/amount
    // the checkout preview and final checkout must agree on. The final checkout
    // routes still re-resolve the rate and return 409 if the cutoff passed.
    const { vatRate, vatBase, vatAmount, total } = resolveRetailVat(
      subtotal,
      discountAmount,
      shippingFee,
    );

    return NextResponse.json({
      subtotal,
      discountAmount,
      shippingFee,
      shippingBreakdown,
      vatRate,
      vatBase,
      vatAmount,
      total,
    });
  } catch (err) {
    if (err instanceof InvalidAddressError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    if (err instanceof UnresolvableAddressError) {
      return NextResponse.json({ error: err.message }, { status: 422 });
    }
    if (err instanceof InvalidCartError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    if (err instanceof ProductsUnavailableError) {
      return NextResponse.json(
        { error: "Couldn't reach the live product catalog. Please try again shortly." },
        { status: 503 },
      );
    }
    if (err instanceof VtpConfigError) {
      return NextResponse.json({ error: err.message }, { status: 500 });
    }
    if (err instanceof CouponQuoteConfigError || err instanceof CouponQuoteApiError) {
      return NextResponse.json({ error: `Could not verify the FREESHIP offer: ${err.message}` }, { status: 503 });
    }
    if (err instanceof VtpApiError) {
      // Most commonly: address not serviceable by ViettelPost, or an unknown province.
      return NextResponse.json({ error: err.message }, { status: 422 });
    }
    return NextResponse.json({ error: "Unexpected error" }, { status: 500 });
  }
}
