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
    const campaignActive = isCoffeeMonthCampaignActive();
    if (campaignActive || body.couponCode) {
      const coupon = await quoteCoupon({
        code: body.couponCode,
        items: lines.map((line) => ({
          product_id: line.bean.id,
          variation_id: line.variationId,
          quantity: line.quantity,
          unit_price: line.unitPrice,
        })),
      });
      couponFreeShipping = coupon.valid && coupon.freeShipping;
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

    return NextResponse.json({
      subtotal,
      shippingFee,
      shippingBreakdown,
      total: subtotal + shippingFee,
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
