import { NextResponse } from "next/server";
import { calculateFee, GhnApiError, GhnConfigError } from "@/lib/ghn";
import {
  cartSubtotal,
  cartWeightGrams,
  isFreeShippingEligible,
  InvalidCartError,
  resolveCartLines,
  type CartLine,
} from "@/lib/cart";
import { resolveNewAddress } from "@/lib/ghn-address";
import { getFreeShippingMinSubtotal } from "@/lib/woocommerce";
import { ProductsUnavailableError } from "@/lib/products";

type FeeRequestBody = {
  /** Old (pre-merger) structure — GHN's own province/district/ward codes. */
  toDistrictId?: number;
  toWardCode?: string;
  /** New (post-merger) structure — the government's 2-tier province/ward codes. */
  newProvinceCode?: string;
  newWardCode?: string;
  legacyCandidateIndex?: number;
  items: CartLine[];
};

function isNonEmptyString(v: unknown): v is string {
  return typeof v === "string" && v.trim().length > 0;
}

export async function POST(request: Request) {
  let body: FeeRequestBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  // Resolve whichever address structure the customer used to GHN's old
  // district/ward codes — the fee API only speaks the pre-merger ones.
  let target: { districtId: number; wardCode: string };
  if (isNonEmptyString(body.newProvinceCode) || isNonEmptyString(body.newWardCode)) {
    if (!isNonEmptyString(body.newProvinceCode) || !isNonEmptyString(body.newWardCode)) {
      return NextResponse.json(
        { error: "newProvinceCode and newWardCode are required" },
        { status: 400 },
      );
    }
    const resolved = await resolveNewAddress({
      newProvinceCode: body.newProvinceCode,
      newWardCode: body.newWardCode,
      candidateIndex: body.legacyCandidateIndex ?? null,
    });
    if (resolved.status === "ambiguous") {
      // The new-format ward spans multiple pre-merger districts — the
      // customer must pick one before a fee can be quoted.
      return NextResponse.json({ ambiguous: true, choices: resolved.choices });
    }
    if (resolved.status === "error") {
      return NextResponse.json({ error: resolved.message }, { status: 422 });
    }
    target = { districtId: resolved.districtId, wardCode: resolved.wardCode };
  } else {
    const toDistrictId = Number(body.toDistrictId);
    const toWardCode = String(body.toWardCode ?? "");
    if (!Number.isFinite(toDistrictId) || toDistrictId <= 0 || !toWardCode) {
      return NextResponse.json(
        { error: "toDistrictId and toWardCode are required" },
        { status: 400 },
      );
    }
    target = { districtId: toDistrictId, wardCode: toWardCode };
  }

  try {
    const lines = await resolveCartLines(body.items);
    const subtotal = cartSubtotal(lines);
    const weightGrams = cartWeightGrams(lines);
    const freeShippingThreshold = await getFreeShippingMinSubtotal();
    const freeShipping = isFreeShippingEligible(subtotal, weightGrams, freeShippingThreshold);

    // A cart that already qualifies for free shipping by weight (a bulk/
    // wholesale order — see FREE_SHIPPING_MIN_WEIGHT_GRAMS) never needs a
    // real GHN quote for this PREVIEW endpoint: skip the call entirely so a
    // heavy cart's weight doesn't have to survive GHN's standard parcel-size
    // limits just to show a $0 fee the customer won't be charged anyway.
    let shippingFee = 0;
    if (!freeShipping) {
      const fee = await calculateFee({
        toDistrictId: target.districtId,
        toWardCode: target.wardCode,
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
    if (err instanceof InvalidCartError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    if (err instanceof ProductsUnavailableError) {
      return NextResponse.json(
        { error: "Couldn't reach the live product catalog. Please try again shortly." },
        { status: 503 },
      );
    }
    if (err instanceof GhnConfigError) {
      return NextResponse.json({ error: err.message }, { status: 500 });
    }
    if (err instanceof GhnApiError) {
      // Most commonly: address not serviceable by GHN, or a bad district/ward pair.
      return NextResponse.json({ error: err.message }, { status: 422 });
    }
    return NextResponse.json({ error: "Unexpected error" }, { status: 500 });
  }
}
