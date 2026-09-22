import { NextResponse } from "next/server";
import { calculateFee, VtpApiError, VtpConfigError } from "@/lib/viettelpost";
import {
  cartSubtotal,
  cartWeightGrams,
  isFreeShippingEligible,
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
import { getFreeShippingMinSubtotal } from "@/lib/woocommerce";
import { ProductsUnavailableError } from "@/lib/products";

type FeeRequestBody = {
  /** Post-merger (2-tier) structure — the government's province/ward codes + names. */
  newProvinceCode?: string;
  newProvinceName?: string;
  newWardCode?: string;
  newWardName?: string;
  streetAddress?: string;
  items: CartLine[];
};

export async function POST(request: Request) {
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
    const freeShippingThreshold = await getFreeShippingMinSubtotal();
    const freeShipping = isFreeShippingEligible(subtotal, weightGrams, freeShippingThreshold);

    // A cart that already qualifies for free shipping by weight (a bulk/
    // wholesale order — see FREE_SHIPPING_MIN_WEIGHT_GRAMS) never needs a
    // real ViettelPost quote for this PREVIEW endpoint: skip the call entirely
    // so a heavy cart's weight doesn't have to survive ViettelPost's standard
    // parcel-size limits just to show a $0 fee the customer won't be charged
    // anyway.
    let shippingFee = 0;
    if (!freeShipping) {
      const fee = await calculateFee({
        receiverProvinceName: address.provinceName,
        receiverAddress: formatDeliveryAddress(address),
        insuranceValue: subtotal,
        items: lines.map((l) => ({
          name: l.bean.name,
          quantity: l.quantity,
          weightGrams: l.unitWeightGrams,
        })),
      });
      shippingFee = fee.total;
    }

    return NextResponse.json({
      subtotal,
      shippingFee,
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
    if (err instanceof VtpApiError) {
      // Most commonly: address not serviceable by ViettelPost, or an unknown province.
      return NextResponse.json({ error: err.message }, { status: 422 });
    }
    return NextResponse.json({ error: "Unexpected error" }, { status: 500 });
  }
}
