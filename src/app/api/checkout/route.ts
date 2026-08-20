import { NextResponse } from "next/server";
import {
  calculateFee,
  createShipment,
  GhnApiError,
  GhnConfigError,
} from "@/lib/ghn";
import {
  attachShipmentToOrder,
  createOrder,
  flagOrderForManualShipping,
  WooCommerceApiError,
  WooCommerceConfigError,
} from "@/lib/woocommerce";
import { cartSubtotal, InvalidCartError, resolveCartLines, type CartLine } from "@/lib/cart";
import { ProductsUnavailableError } from "@/lib/products";
import { formatVnd } from "@/lib/currency";

type CheckoutRequestBody = {
  customer: {
    name: string;
    phone: string;
    email?: string;
  };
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
  let body: CheckoutRequestBody;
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

  // Never trust a client-computed fee: recompute it here, right before the
  // amount is baked into the COD total the shipper will collect.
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

  // 1) Create the WooCommerce order — this is the order-of-record even if
  //    the GHN shipment creation below fails.
  let order;
  try {
    order = await createOrder({
      lineItems: lines.map((l) => ({
        product_id: l.bean.id,
        name: l.bean.name,
        quantity: l.quantity,
        total: String(l.lineTotal),
      })),
      shippingFee,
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
      internalNote: `GHN address codes — province:${address.provinceId} district:${address.districtId} ward:${address.wardCode}. COD total ${formatVnd(total)}.`,
    });
  } catch (err) {
    if (err instanceof WooCommerceConfigError) {
      return NextResponse.json({ error: err.message }, { status: 500 });
    }
    if (err instanceof WooCommerceApiError) {
      return NextResponse.json(
        { error: `Could not create the order: ${err.message}` },
        { status: 502 },
      );
    }
    throw err;
  }

  // 2) Create the actual GHN shipment. If this fails, the WooCommerce order
  //    still exists — flag it for manual booking rather than losing it.
  try {
    const shipment = await createShipment({
      toName: customer.name,
      toPhone: customer.phone,
      toAddress: address.streetAddress,
      toDistrictId: Number(address.districtId),
      toWardCode: address.wardCode,
      codAmount: total,
      insuranceValue: subtotal,
      items: lines.map((l) => ({
        name: l.bean.name,
        quantity: l.quantity,
        weightGrams: l.bean.weightGrams,
      })),
      note: `WooCommerce order #${order.number}`,
    });

    await attachShipmentToOrder(order.id, shipment.order_code, shipment.expected_delivery_time);

    return NextResponse.json({
      orderNumber: order.number,
      trackingCode: shipment.order_code,
      eta: shipment.expected_delivery_time,
      subtotal,
      shippingFee,
      total,
    });
  } catch (err) {
    const reason = err instanceof Error ? err.message : "Unknown error";
    await flagOrderForManualShipping(order.id, reason).catch(() => {
      // If even this fails, the order is still safely recorded in WooCommerce
      // with its default status — worst case the shop owner notices it
      // hasn't shipped and books it manually.
    });

    return NextResponse.json({
      orderNumber: order.number,
      trackingCode: null,
      eta: null,
      subtotal,
      shippingFee,
      total,
      warning:
        "Your order was placed, but we couldn't book the shipment automatically. Our team will confirm shipping with you shortly.",
    });
  }
}
