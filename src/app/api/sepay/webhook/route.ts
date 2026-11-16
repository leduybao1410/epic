import { invoiceMetadata } from "@/lib/retail-vat";
import { NextResponse } from "next/server";
import { createOrder, WooCommerceApiError, WooCommerceConfigError } from "@/lib/woocommerce";
import { verifyInboundWebhook } from "@/lib/sepay";
import { claimPendingOrder, putCompletedOrder, type PendingOrder } from "@/lib/pendingOrders";
import { formatVnd } from "@/lib/currency";
import { campaignAttributionMetaData } from "@/lib/attribution";
import { promotionMetaData } from "@/lib/promotion";
import {
  COFFEE_MONTH_COUPON_CODE,
  COFFEE_MONTH_ENDS_AT,
  parseSepayTransactionTime,
} from "@/lib/coffee-month-campaign";

/**
 * The ONLY place a WooCommerce order gets created for a SePay-paid checkout.
 * SePay's gateway calls this (the IPN) once a payment completes on its hosted
 * page. Nothing here is reachable from the checkout flow itself —
 * `/api/sepay/checkout` only ever builds the signed checkout form and stashes
 * a pending record; this route is what turns that into a real order.
 *
 * Payload shape follows developer.sepay.vn's gateway IPN docs:
 *   { timestamp, notification_type: "ORDER_PAID" | "TRANSACTION_VOID",
 *     order: { id, order_id, order_status, order_currency, order_amount,
 *              order_invoice_number, custom_data, user_agent, ip_address,
 *              order_description },
 *     transaction: { id, payment_method, transaction_id, ... },
 *     customer: {...} | null }
 * `order.order_invoice_number` is the orderId we generated at checkout
 * (`generateSepayOrderId()`); `order.order_amount` is the paid amount
 * (string, e.g. "100000.00").
 *
 * Auth: SePay sends the merchant secret key as `X-Secret-Key` when the IPN's
 * auth type is SECRET_KEY (see `verifyInboundWebhook` in src/lib/sepay.ts).
 */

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
  if (!verifyInboundWebhook(request.headers.get("x-secret-key"))) {
    return failureResponse("UNAUTHORIZED", 401);
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return failureResponse("INVALID_JSON");
  }

  if (body.notification_type !== "ORDER_PAID") {
    // Anything else (e.g. TRANSACTION_VOID for a card chargeback/refund) is
    // not a payment we placed an order on — ack so SePay doesn't retry a call
    // that will never need action.
    return successResponse();
  }

  const order = (body.order ?? {}) as Record<string, unknown>;
  if (order.order_status !== "CAPTURED") {
    // Authorized-but-not-captured (or any other in-flight state) is not a
    // completed payment — ack and do nothing.
    return successResponse();
  }

  const orderId = typeof order.order_invoice_number === "string" ? order.order_invoice_number.trim() : "";
  const amountRaw = order.order_amount;

  if (!orderId || amountRaw === undefined) {
    // Can't correlate this call to anything — ack anyway so SePay doesn't
    // retry forever; nothing gets created.
    return successResponse();
  }

  const transaction = (body.transaction ?? {}) as Record<string, unknown>;
  const referenceCode = String(transaction.transaction_id ?? order.id ?? "");

  // Atomically take ownership of this pending order. A duplicate delivery of
  // the *same* IPN (SePay retries on non-2xx/non-success-body, or
  // double-fires) finds nothing here and is a safe, silent no-op — this IS
  // the idempotency guard, not an extra flag on the record.
  const pending: PendingOrder | null = await claimPendingOrder(orderId);
  if (!pending) {
    // Either already processed, or an orderId we never issued / that
    // expired. Ack so SePay's delivery log shows success; there's nothing
    // unsafe about acking an unknown/duplicate order id.
    return successResponse();
  }

  const amount = Math.round(Number(amountRaw));
  if (!Number.isFinite(amount) || Math.round(amount) !== Math.round(pending.amount)) {
    // Amount mismatch — do NOT create the order. Nothing was ever written to
    // WooCommerce, so the customer's cart is unaffected; this needs a human
    // to look at (SePay's own order/transaction dashboard + `referenceCode`
    // is the audit trail since we have no order to attach a note to).
    // Returning a non-success body lets SePay's auto-retry + failure-alert
    // settings do their job.
    await putCompletedOrder(orderId, {
      status: "failed",
      reason: `Amount mismatch: expected ${pending.amount}, got ${amount}`,
    });
    return failureResponse("AMOUNT_MISMATCH");
  }

  const hasCoffeeMonthCoupon = pending.coupon?.codes.some(
    (code) => code.trim().toUpperCase() === COFFEE_MONTH_COUPON_CODE,
  );
  if (hasCoffeeMonthCoupon) {
    const transactionDate = typeof transaction.transaction_date === "string"
      ? parseSepayTransactionTime(transaction.transaction_date)
      : null;
    if (transactionDate === null || transactionDate >= COFFEE_MONTH_ENDS_AT) {
      const reason = transactionDate === null
        ? "A payment with FREESHIP could not be confirmed against the campaign cutoff because SePay omitted transaction_date."
        : "SePay confirmed payment after the FREESHIP campaign ended; manual refund or shipping-fee follow-up is required.";
      console.error("[sepay webhook] paid FREESHIP order requires manual review", {
        orderId,
        referenceCode,
        transactionDate,
      });
      await putCompletedOrder(orderId, {
        status: "failed",
        reason,
        reasonCode: transactionDate === null
          ? "campaign_payment_time_unverifiable"
          : "campaign_payment_after_cutoff",
      });
      return successResponse();
    }
  }

  // Create the WooCommerce order — paid, unlike the COD flow. ViettelPost
  // shipment booking is deliberately NOT done here: it used to fire
  // automatically the moment payment was confirmed, but every shipment now
  // gets a staff review first (see the matching comment in
  // /api/checkout/route.ts and the epic-viettelpost-shipping wp-admin
  // plugin's "Ship via ViettelPost" / "Create ViettelPost shipment(s)"
  // actions) — including this route's own prepaid ones, since "already paid"
  // isn't the same guarantee as "address/weight/recipient checked out".
  let orderResponse;
  try {
    orderResponse = await createOrder({
      lineItems: pending.lineItems,
      shippingFee: pending.shippingFee,
      billing: pending.billing,
      shipping: pending.shipping,
      customerId: pending.customerId,
      // Customer's optional delivery note, frozen into the pending record at
      // checkout → WooCommerce's native customer_note.
      customerNote: pending.customerNote || undefined,
      paymentMethod: {
        id: "sepay",
        title: "Thanh toán qua SePay",
        setPaid: true,
      },
      // Frozen at checkout time (see /api/sepay/checkout) — NOT re-validated
      // against live coupon state here. The amount the customer already
      // paid on SePay's page has this discount baked in, so re-checking now
      // and finding the coupon no longer valid would leave no good option
      // (refund? charge more?) — same tradeoff already accepted for
      // subtotal/shippingFee.
      couponLines: pending.coupon?.couponLines,
      feeLines: [...(pending.coupon?.feeLines ?? []), ...(pending.vatAmount !== undefined ? [{ name: "VAT (8%)", total: String(pending.vatAmount), tax_status: "none" as const }] : [])],
      internalNote:
        `Paid via SePay — orderId ${orderId}, reference ${referenceCode || "n/a"}, amount ${amount}.` +
        (pending.realShippingFee !== undefined && pending.realShippingFee !== pending.shippingFee
          ? ` Free shipping applied — real ViettelPost quote was ${formatVnd(pending.realShippingFee)}, waived for the customer.`
          : "") +
        (pending.coupon
          ? ` Coupon(s) applied: ${pending.coupon.codes.join(", ")} — ${formatVnd(pending.coupon.discountAmount)} off.`
          : ""),
      metaData: [
        ...invoiceMetadata(pending.invoice),
        ...(pending.vatAmount !== undefined ? [{ key: "_epic_vat_rate", value: "8" }, { key: "_epic_vat_base", value: String(pending.vatBase ?? 0) }] : []),
        { key: "_sepay_order_id", value: orderId },
        { key: "_sepay_reference", value: referenceCode },
        ...(pending.shippingBreakdown
          ? [
              { key: "_epic_shipping_quote_breakdown", value: JSON.stringify(pending.shippingBreakdown) },
              { key: "_epic_shipping_quote_service", value: pending.shippingService ?? "" },
            ]
          : []),
        ...campaignAttributionMetaData(pending.attribution),
        ...promotionMetaData(pending.promotion),
        ...(pending.analyticsId
          ? [{ key: "_epic_analytics_id", value: pending.analyticsId }]
          : []),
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

  // No ViettelPost shipment exists yet at this point, by design — see the
  // comment above. trackingCode/eta stay null until staff book it from
  // wp-admin. The pending order's own `vtp` receiver details (see
  // /api/sepay/checkout + PendingOrder in lib/pendingOrders.ts) are what
  // staff use to book it there.
  const confirmedAt = new Date().toISOString();
  await putCompletedOrder(orderId, {
    status: "paid",
    orderNumber: orderResponse.number,
    trackingCode: null,
    eta: null,
    subtotal: pending.subtotal,
    shippingFee: pending.shippingFee,
    discountAmount: pending.coupon?.discountAmount,
    vatAmount: pending.vatAmount,
    total: pending.amount,
    confirmedAt,
  });

  return successResponse();
}
