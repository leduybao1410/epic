import { NextResponse } from "next/server";
import { createShipment, GhnApiError, GhnConfigError } from "@/lib/ghn";
import {
  attachShipmentToOrder,
  createOrder,
  flagOrderForManualShipping,
  WooCommerceApiError,
  WooCommerceConfigError,
} from "@/lib/woocommerce";
import { verifyInboundWebhook } from "@/lib/vietqr";
import { claimPendingOrder, putCompletedOrder, type PendingOrder } from "@/lib/pendingOrders";

/**
 * The ONLY place a WooCommerce order gets created for a VietQR-paid
 * checkout. VietQR calls this ("Transaction Sync" in their docs) once a
 * transfer matching our QR lands in the merchant account. Nothing here is
 * reachable from the checkout flow itself — `/api/vietqr/checkout` only ever
 * generates a QR and stashes a pending record; this route is what turns
 * that into a real order.
 *
 * Field names below follow api.vietqr.vn's "Transaction Sync" + "Test
 * Callback" docs, which are inconsistent about casing across their own
 * pages (`transactionid` vs `transactionId`, etc.) — `pick()` reads either.
 * Re-verify the exact shape against the sandbox once VietQR's test-callback
 * tool is available and adjust the field list if it differs.
 */

function pick(body: Record<string, unknown>, ...keys: string[]): unknown {
  for (const key of keys) {
    if (body[key] !== undefined && body[key] !== null) return body[key];
  }
  return undefined;
}

// Response shape VietQR's docs describe for the merchant's Transaction Sync
// endpoint. Included under a few different key names since their examples
// disagree (`object` vs `data`, `reftransactionid` vs `refTransactionId`).
function ackResponse(refTransactionId: string) {
  return {
    error: false,
    errorReason: null,
    toastMessage: "Transaction processed successfully",
    object: { reftransactionid: refTransactionId },
    data: { refTransactionId: refTransactionId },
  };
}

function errorResponse(reason: string) {
  return {
    error: true,
    errorReason: reason,
    toastMessage: reason,
    object: null,
    data: null,
  };
}

export async function POST(request: Request) {
  if (!verifyInboundWebhook(request.headers.get("authorization"))) {
    return NextResponse.json(errorResponse("UNAUTHORIZED"), { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(errorResponse("INVALID_JSON"), { status: 400 });
  }

  const orderId = String(pick(body, "orderId", "orderid") ?? "");
  const amountRaw = pick(body, "amount");
  const transType = String(pick(body, "transType", "transtype") ?? "C");
  const transactionRef = String(
    pick(body, "referenceNumber", "referencenumber", "transactionId", "transactionid") ?? "",
  );

  if (!orderId || amountRaw === undefined) {
    // Can't correlate this call to anything — ack anyway so VietQR doesn't
    // retry forever on a malformed test ping, but nothing gets created.
    return NextResponse.json(errorResponse("MISSING_ORDER_ID_OR_AMOUNT"), { status: 400 });
  }

  if (transType === "D") {
    // Debit/outgoing — not a payment received. Ignore.
    return NextResponse.json(ackResponse(transactionRef || orderId));
  }

  // Atomically take ownership of this pending order. A duplicate delivery of
  // the *same* webhook (VietQR retries on non-2xx, or double-fires) finds
  // nothing here and is a safe, silent no-op — this IS the idempotency
  // guard, not an extra flag on the record.
  const pending: PendingOrder | null = await claimPendingOrder(orderId);
  if (!pending) {
    // Either already processed, or an orderId we never issued / that
    // expired. Ack so VietQR's delivery dashboard shows success; there's
    // nothing unsafe about acking an unknown/duplicate order id.
    return NextResponse.json(ackResponse(transactionRef || orderId));
  }

  const amount = Number(amountRaw);
  if (!Number.isFinite(amount) || Math.round(amount) !== Math.round(pending.amount)) {
    // Amount mismatch — do NOT create the order. Nothing was ever written to
    // WooCommerce, so the customer's cart is unaffected; this needs a human
    // to look at (VietQR's own dashboard + `referenceNumber` is the audit
    // trail since we have no order to attach a note to).
    await putCompletedOrder(orderId, {
      status: "failed",
      reason: `Amount mismatch: expected ${pending.amount}, got ${amount}`,
    });
    return NextResponse.json(errorResponse("AMOUNT_MISMATCH"), { status: 400 });
  }

  // 1) Create the WooCommerce order — paid, unlike the COD flow. This is the
  //    order-of-record even if the GHN shipment step below fails.
  let order;
  try {
    order = await createOrder({
      lineItems: pending.lineItems,
      shippingFee: pending.shippingFee,
      billing: pending.billing,
      shipping: pending.shipping,
      paymentMethod: {
        id: "vietqr",
        title: "Chuyển khoản VietQR",
        setPaid: true,
      },
      internalNote: `Paid via VietQR — orderId ${orderId}, VietQR reference ${transactionRef || "n/a"}, amount ${amount}.`,
      metaData: [
        { key: "_vietqr_order_id", value: orderId },
        { key: "_vietqr_reference", value: transactionRef },
      ],
    });
  } catch (err) {
    const reason = err instanceof Error ? err.message : "Unknown error";
    await putCompletedOrder(orderId, { status: "failed", reason });
    if (err instanceof WooCommerceConfigError || err instanceof WooCommerceApiError) {
      // Money has been received but we couldn't record the order — this
      // needs manual follow-up. Ack VietQR (the payment itself is fine and
      // shouldn't be retried) but surface a 500 in our own logs.
      console.error("[vietqr webhook] WooCommerce order creation failed after payment", {
        orderId,
        reason,
      });
      return NextResponse.json(ackResponse(transactionRef || orderId));
    }
    throw err;
  }

  // 2) Create the GHN shipment as PREPAID (shop pays the shipper — the
  //    customer already paid us, so cod_amount must be 0).
  try {
    const shipment = await createShipment({
      toName: pending.shipping.first_name,
      toPhone: pending.shipping.phone,
      toAddress: pending.shipping.address_1,
      toDistrictId: pending.ghn.toDistrictId,
      toWardCode: pending.ghn.toWardCode,
      codAmount: 0,
      insuranceValue: pending.subtotal,
      items: pending.ghn.items,
      note: `WooCommerce order #${order.number} — prepaid via VietQR`,
      paymentTypeId: 1,
    });

    await attachShipmentToOrder(order.id, shipment.order_code, shipment.expected_delivery_time);

    await putCompletedOrder(orderId, {
      status: "paid",
      orderNumber: order.number,
      trackingCode: shipment.order_code,
      eta: shipment.expected_delivery_time,
      subtotal: pending.subtotal,
      shippingFee: pending.shippingFee,
      total: pending.amount,
    });
  } catch (err) {
    const reason = err instanceof Error ? err.message : "Unknown error";
    if (err instanceof GhnConfigError || err instanceof GhnApiError) {
      await flagOrderForManualShipping(order.id, reason).catch(() => {});
    }
    await putCompletedOrder(orderId, {
      status: "paid",
      orderNumber: order.number,
      trackingCode: null,
      eta: null,
      subtotal: pending.subtotal,
      shippingFee: pending.shippingFee,
      total: pending.amount,
      warning:
        "Payment received and order placed, but shipment booking failed — needs manual follow-up.",
    });
  }

  return NextResponse.json(ackResponse(transactionRef || orderId));
}
