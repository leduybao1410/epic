import { NextResponse } from "next/server";
import { calculateFee, GhnApiError, GhnConfigError } from "@/lib/ghn";
import {
  cartSubtotal,
  isFreeShippingEligible,
  InvalidCartError,
  resolveCartLines,
  type CartLine,
} from "@/lib/cart";
import { getFreeShippingMinSubtotal } from "@/lib/woocommerce";
import { ProductsUnavailableError } from "@/lib/products";

type FeeRequestBody = {
  toDistrictId: number;
  toWardCode: string;
  items: CartLine[];
};

export async function POST(request: Request) {
  let body: FeeRequestBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const toDistrictId = Number(body.toDistrictId);
  const toWardCode = String(body.toWardCode ?? "");
  if (!Number.isFinite(toDistrictId) || toDistrictId <= 0 || !toWardCode) {
    return NextResponse.json(
      { error: "toDistrictId and toWardCode are required" },
      { status: 400 },
    );
  }

  try {
    const lines = await resolveCartLines(body.items);
    const subtotal = cartSubtotal(lines);

    // Fetched in parallel: the real GHN quote doesn't depend on the
    // admin-editable free-shipping threshold, and vice versa. Applying the
    // same free-shipping rule here as the real checkout routes keeps this
    // preview from ever showing a fee the customer won't actually be charged.
    const [fee, freeShippingThreshold] = await Promise.all([
      calculateFee({
        toDistrictId,
        toWardCode,
        insuranceValue: subtotal,
        items: lines.map((l) => ({
          name: l.bean.name,
          quantity: l.quantity,
          weightGrams: l.bean.weightGrams,
        })),
      }),
      getFreeShippingMinSubtotal(),
    ]);

    const shippingFee = isFreeShippingEligible(subtotal, freeShippingThreshold) ? 0 : fee.total;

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
