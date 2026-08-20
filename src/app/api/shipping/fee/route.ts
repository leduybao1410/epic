import { NextResponse } from "next/server";
import { calculateFee, GhnApiError, GhnConfigError } from "@/lib/ghn";
import {
  cartSubtotal,
  InvalidCartError,
  resolveCartLines,
  type CartLine,
} from "@/lib/cart";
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

    const fee = await calculateFee({
      toDistrictId,
      toWardCode,
      insuranceValue: subtotal,
      items: lines.map((l) => ({
        name: l.bean.name,
        quantity: l.quantity,
        weightGrams: l.bean.weightGrams,
      })),
    });

    return NextResponse.json({
      subtotal,
      shippingFee: fee.total,
      total: subtotal + fee.total,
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
