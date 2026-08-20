import { NextResponse } from "next/server";
import { calculateFee, GhnApiError, GhnConfigError } from "@/lib/ghn";
import { cartSubtotal, InvalidCartError, resolveCartLines, type CartLine } from "@/lib/cart";
import { ProductsUnavailableError } from "@/lib/products";
import {
  generateQr,
  generateVietQrOrderId,
  VietQrApiError,
  VietQrConfigError,
} from "@/lib/vietqr";
import {
  PENDING_ORDER_TTL_SECONDS,
  PendingOrderStoreApiError,
  PendingOrderStoreConfigError,
  putPendingOrder,
} from "@/lib/pendingOrders";

/**
 * Starts a VietQR-paid checkout. Unlike `/api/checkout` (COD), this route
 * NEVER creates a WooCommerce order — it only computes the total, generates
 * a QR, and stashes the checkout payload in the pending-order store. The
 * WooCommerce order is created exactly once, from `/api/vietqr/webhook`,
 * only after VietQR confirms the transfer actually happened.
 */

type VietQrCheckoutRequestBody = {
  customer: { name: string; phone: string; email?: string };
  address: {
    provinceId: number;
    provinceName: string;
    districtId: number;
    districtName: string;
    wardCode: string;
    wardName: string;
    streetAddress: string;
  };
  items: CartLine[];
};

function isNonEmptyString(v: unknown): v is string {
  return typeof v === "string" && v.trim().length > 0;
}

export async function POST(request: Request) {
  let body: VietQrCheckoutRequestBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { customer, address } = body ?? {};
  if (!customer || !isNonEmptyString(customer.name) || !isNonEmptyString(customer.phone)) {
    return NextResponse.json({ error: "Customer name and phone are required" }, { status: 400 });
  }
  if (
    !address ||
    !Number.isFinite(Number(address.provinceId)) ||
    !Number.isFinite(Number(address.districtId)) ||
    !isNonEmptyString(address.wardCode) ||
    !isNonEmptyString(address.streetAddress)
  ) {
    return NextResponse.json({ error: "Complete delivery address is required" }, { status: 400 });
  }

  let lines;
  try {
    lines = await resolveCartLines(body.items);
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
    throw err;
  }
  const subtotal = cartSubtotal(lines);

  // Never trust a client-computed fee — same rule as the COD checkout route.
  let shippingFee: number;
  try {
    const fee = await calculateFee({
      toDistrictId: Number(address.districtId),
      toWardCode: address.wardCode,
      insuranceValue: subtotal,
      items: lines.map((l) => ({
        name: l.bean.name,
        quantity: l.quantity,
        weightGrams: l.bean.weightGrams,
      })),
    });
    shippingFee = fee.total;
  } catch (err) {
    if (err instanceof GhnConfigError) {
      return NextResponse.json({ error: err.message }, { status: 500 });
    }
    if (err instanceof GhnApiError) {
      return NextResponse.json(
        { error: `Could not calculate shipping for this address: ${err.message}` },
        { status: 422 },
      );
    }
    throw err;
  }

  const total = subtotal + shippingFee;
  const orderId = generateVietQrOrderId();

  // 1) Ask VietQR for a dynamic, order-specific QR. Nothing is written to
  //    WooCommerce yet — if this fails, the customer's cart is untouched.
  let qr;
  try {
    qr = await generateQr({ orderId, amount: total });
  } catch (err) {
    if (err instanceof VietQrConfigError) {
      return NextResponse.json({ error: err.message }, { status: 500 });
    }
    if (err instanceof VietQrApiError) {
      return NextResponse.json(
        { error: `Could not generate a payment QR: ${err.message}` },
        { status: 502 },
      );
    }
    throw err;
  }

  // 2) Stash everything the webhook will need to actually place the order.
  //    This is the ONLY place checkout data is persisted for a VietQR
  //    payment — the WooCommerce order itself is created later, on callback.
  try {
    await putPendingOrder({
      orderId,
      amount: total,
      subtotal,
      shippingFee,
      lineItems: lines.map((l) => ({
        product_id: l.bean.id,
        name: l.bean.name,
        quantity: l.quantity,
        total: String(l.lineTotal),
      })),
      billing: {
        first_name: customer.name,
        phone: customer.phone,
        email: customer.email,
        address_1: address.streetAddress,
        address_2: address.wardName,
        city: address.districtName,
        state: address.provinceName,
        country: "VN",
      },
      shipping: {
        first_name: customer.name,
        phone: customer.phone,
        address_1: address.streetAddress,
        address_2: address.wardName,
        city: address.districtName,
        state: address.provinceName,
        country: "VN",
      },
      ghn: {
        toDistrictId: Number(address.districtId),
        toWardCode: address.wardCode,
        items: lines.map((l) => ({
          name: l.bean.name,
          quantity: l.quantity,
          weightGrams: l.bean.weightGrams,
        })),
      },
      createdAt: Date.now(),
    });
  } catch (err) {
    if (err instanceof PendingOrderStoreConfigError) {
      return NextResponse.json({ error: err.message }, { status: 500 });
    }
    if (err instanceof PendingOrderStoreApiError) {
      // Most likely cause: the epic-vietqr-payment WordPress plugin isn't
      // installed/activated, or its REST routes aren't registered yet. A
      // real VietQR QR was already generated above — but showing it without
      // a pending record behind it would just look like a broken payment
      // (immediate "expired"), so fail the whole request instead.
      return NextResponse.json(
        {
          error: `Could not save the pending order — is the epic-vietqr-payment WordPress plugin installed and configured? (${err.message})`,
        },
        { status: 502 },
      );
    }
    throw err;
  }

  return NextResponse.json({
    orderId,
    qrImage: qr.qrImage,
    subtotal,
    shippingFee,
    total,
    expiresInSeconds: PENDING_ORDER_TTL_SECONDS,
  });
}
