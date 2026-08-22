import { NextResponse } from "next/server";
import { createOrder, WooCommerceApiError, WooCommerceConfigError } from "@/lib/woocommerce";
import { verifyInboundWebhook } from "@/lib/sepay";
import { claimPendingOrder, putCompletedOrder, type PendingOrder } from "@/lib/pendingOrders";
import { formatVnd } from "@/lib/currency";

/**
 * The ONLY place a WooCommerce order gets created for a SePay-paid checkout.
 * SePay calls this once a transfer matching our linked bank account lands.
 * Nothing here is reachable from the checkout flow itself —
 * `/api/sepay/checkout` only ever builds a QR and stashes a pending record;
 * this route is what turns that into a real order.
 *
 * Payload shape follows developer.sepay.vn's webhook docs:
 *   { id, gateway, transactionDate, accountNumber, subAccount, code,
 *     content, transferType: "in"|"out", description, transferAmount,
 *     accumulated, referenceCode }
 * `code` is the payment code SePay auto-extracts from `content` using the
 * prefix rule configured at Company → General settings — it should equal
 * the orderId we embedded as the transfer content in
 * `generateSepayOrderId()`/`buildQrImageUrl()`. Fall back to scanning
 * `content` directly in case the prefix rule isn't configured (or doesn't
 * match) yet, e.g. while first wiring up the sandbox.
 */

const ORDER_CODE_PREFIX = process.env.SEPAY_ORDER_CODE_PREFIX ?? "EPIC";
const ORDER_ID_PATTERN = new RegExp(`${ORDER_CODE_PREFIX}[A-Z0-9]+`);

function extractOrderId(body: Record<string, unknown>): string {
  const code = body.code;
  if (typeof code === "string" && code.trim()) return code.trim();

  const content = body.content;
  if (typeof content === "string") {
    const match = content.toUpperCase().match(ORDER_ID_PATTERN);
    if (match) return match[0];
  }
  return "";
}

function successResponse() {
  return NextResponse.json({ success: true }, { status: 200 });
}

function failureResponse(reason: string, status = 400) {
  // SePay only cares that the body ISN'T exactly `{"success": true}` to
  // treat this as a failure worth retrying/alerting on — the `error` field
  // is purely for our own logs/debugging.
  return NextResponse.json({ success: false, error: reason }, { status });
}

export async function POST(request: Request) {
  if (!verifyInboundWebhook(request.headers.get("authorization"))) {
    return failureResponse("UNAUTHORIZED", 401);
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return failureResponse("INVALID_JSON");
  }

  const transferType = String(body.transferType ?? "in");
  if (transferType !== "in") {
    // Outgoing transfer on the linked account — not a payment received. Ack
    // so SePay doesn't retry a call that will never need action.
    return successResponse();
  }

  const orderId = extractOrderId(body);
  const amountRaw = body.transferAmount;
  const referenceCode = String(body.referenceCode ?? body.id ?? "");

  if (!orderId || amountRaw === undefined) {
    // Can't correlate this call to anything — ack anyway so SePay doesn't
    // retry forever on an unrelated transaction on the same bank account
    // (e.g. a manual transfer with no order code in the memo); nothing
    // gets created.
    return successResponse();
  }

  // Atomically take ownership of this pending order. A duplicate delivery of
  // the *same* webhook (SePay retries on non-2xx/non-success-body, or
  // double-fires) finds nothing here and is a safe, silent no-op — this IS
  // the idempotency guard, not an extra flag on the record.
  const pending: PendingOrder | null = await claimPendingOrder(orderId);
  if (!pending) {
    // Either already processed, or an orderId we never issued / that
    // expired. Ack so SePay's delivery log shows success; there's nothing
    // unsafe about acking an unknown/duplicate order id.
    return successResponse();
  }

  const amount = Number(amountRaw);
  if (!Number.isFinite(amount) || Math.round(amount) !== Math.round(pending.amount)) {
    // Amount mismatch — do NOT create the order. Nothing was ever written to
    // WooCommerce, so the customer's cart is unaffected; this needs a human
    // to look at (SePay's own transaction dashboard + `referenceCode` is the
    // audit trail since we have no order to attach a note to). Returning a
    // non-success body lets SePay's auto-retry + failure-alert settings
    // (Company → Webhooks → Alerts) do their job.
    await putCompletedOrder(orderId, {
      status: "failed",
      reason: `Amount mismatch: expected ${pending.amount}, got ${amount}`,
    });
    return failureResponse("AMOUNT_MISMATCH");
  }

  // Create the WooCommerce order — paid, unlike the COD flow. GHN shipment
  // booking is deliberately NOT done here: it used to fire automatically
  // the moment payment was confirmed, but every shipment now gets a staff
  // review first (see the matching comment in /api/checkout/route.ts and
  // the epic-ghn-shipping wp-admin plugin's "Ship via GHN" / "Create GHN
  // shipment(s)" actions) — including this route's own prepaid ones, since
  // "already paid" isn't the same guarantee as "address/weight/recipient
  // checked out".
  let order;
  try {
    order = await createOrder({
      lineItems: pending.lineItems,
      shippingFee: pending.shippingFee,
      billing: pending.billing,
      shipping: pending.shipping,
      paymentMethod: {
        id: "sepay",
        title: "Chuyển khoản ngân hàng (SePay)",
        setPaid: true,
      },
      // Frozen at checkout time (see /api/sepay/checkout) — NOT re-validated
      // against live coupon state here. The QR amount the customer already
      // paid has this discount baked in, so re-checking now and finding the
      // coupon no longer valid would leave no good option (refund? charge
      // more?) — same tradeoff already accepted for subtotal/shippingFee.
      couponLines: pending.coupon?.couponLines,
      feeLines: pending.coupon?.feeLines,
      internalNote:
        `Paid via SePay — orderId ${orderId}, reference ${referenceCode || "n/a"}, amount ${amount}.` +
        (pending.realShippingFee !== undefined && pending.realShippingFee !== pending.shippingFee
          ? ` Free shipping applied — real GHN quote was ${formatVnd(pending.realShippingFee)}, waived for the customer.`
          : "") +
        (pending.coupon
          ? ` Coupon(s) applied: ${pending.coupon.codes.join(", ")} — ${formatVnd(pending.coupon.discountAmount)} off.`
          : ""),
      metaData: [
        { key: "_sepay_order_id", value: orderId },
        { key: "_sepay_reference", value: referenceCode },
      ],
    });
  } catch (err) {
    const reason = err instanceof Error ? err.message : "Unknown error";
    await putCompletedOrder(orderId, { status: "failed", reason });
    if (err instanceof WooCommerceConfigError || err instanceof WooCommerceApiError) {
      // Money has been received but we couldn't record the order — this
      // needs manual follow-up. Ack SePay (the payment itself is fine and
      // shouldn't be retried) but surface a 500 in our own logs.
      console.error("[sepay webhook] WooCommerce order creation failed after payment", {
        orderId,
        reason,
      });
      return successResponse();
    }
    throw err;
  }

  // No GHN shipment exists yet at this point, by design — see the comment
  // above. trackingCode/eta stay null until staff book it from wp-admin.
  await putCompletedOrder(orderId, {
    status: "paid",
    orderNumber: order.number,
    trackingCode: null,
    eta: null,
    subtotal: pending.subtotal,
    shippingFee: pending.shippingFee,
    discountAmount: pending.coupon?.discountAmount,
    total: pending.amount,
  });

  return successResponse();
}
