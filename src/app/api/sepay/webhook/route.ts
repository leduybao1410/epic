import {
  RETAIL_VAT_CUTOFF_AT,
  invoiceMetadata,
  pendingOrderVatRate,
  resolveRetailVatRate,
  vatFeeName,
} from "@/lib/retail-vat";
import { NextResponse } from "next/server";
import { createOrder, WooCommerceApiError, WooCommerceConfigError } from "@/lib/woocommerce";
import { verifyInboundWebhook } from "@/lib/sepay";
import { claimPendingOrder, putCompletedOrder, putPendingOrder, type PendingOrder } from "@/lib/pendingOrders";
import { formatVnd } from "@/lib/currency";
import { campaignAttributionMetaData } from "@/lib/attribution";
import { promotionMetaData } from "@/lib/promotion";
import {
  COFFEE_MONTH_COUPON_CODE,
  COFFEE_MONTH_ENDS_AT,
} from "@/lib/coffee-month-campaign";

/** SePay transaction_date is Vietnam-local unless it carries an explicit offset. */
function parseSepayTransactionDateTime(value: string): number | null {
  const input = value.trim();
  const vietnamLocal = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}$/.test(input)
    ? `${input.replace(" ", "T")}+07:00`
    : input;
  const timestamp = Date.parse(vietnamLocal);
  return Number.isFinite(timestamp) ? timestamp : null;
}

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

/**
 * Persists a paid_needs_review handoff and, if storage is still unavailable
 * after a short retry, releases the just-claimed pending record back to the
 * store so SePay's retried IPN can claim it again instead of finding a
 * consumed order id with no durable accounting record.
 */
async function persistPaidNeedsReview(
  orderId: string,
  pending: PendingOrder,
  result: Parameters<typeof putCompletedOrder>[1],
): Promise<boolean> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      await putCompletedOrder(orderId, result);
      return true;
    } catch (err) {
      lastError = err;
      console.error("[sepay webhook] paid-needs-review completion write failed", {
        orderId,
        attempt,
      });
    }
  }
  try {
    await putPendingOrder(pending);
  } catch (restoreErr) {
    console.error("[sepay webhook] could not restore claimed pending order after storage failure", {
      orderId,
      error: restoreErr instanceof Error ? restoreErr.name : "unknown",
      writeError: lastError instanceof Error ? lastError.name : "unknown",
    });
  }
  return false;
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
  const transactionDateRaw = typeof transaction.transaction_date === "string"
    ? transaction.transaction_date
    : null;
  const transactionDate = transactionDateRaw !== null
    ? parseSepayTransactionDateTime(transactionDateRaw)
    : null;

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

  // VAT cutoff reconciliation takes precedence over unrelated campaign
  // coupon failures: if a legacy 8% payment crossed the VAT cutoff, it must be
  // recorded as paid_needs_review rather than being classified only as a
  // FREESHIP campaign failure. The `pending.amount` above is the frozen
  // gateway amount; never reprice it here. An old 8% quote paid BEFORE the
  // cutoff (even if its IPN arrived late) is fulfilled once at the old price.
  // A payment that crossed the cutoff — or whose verified transaction_date is
  // missing when the cutoff has passed — is NOT auto-repriced and does NOT
  // create a duplicate/incorrect WooCommerce order: it is recorded durably for
  // accounting/staff review via the paid_needs_review completed state.
  const frozenVatRate = pendingOrderVatRate(pending);
  if (frozenVatRate === 8) {
    const paidBeforeCutoff = transactionDate !== null && transactionDate < RETAIL_VAT_CUTOFF_AT;
    const crossedCutoff = transactionDate !== null && transactionDate >= RETAIL_VAT_CUTOFF_AT;
    const missingDateAtOrAfterCutoff =
      transactionDate === null && resolveRetailVatRate() >= 10;
    if (crossedCutoff || missingDateAtOrAfterCutoff) {
      const reasonCode = transactionDate === null
        ? "vat_payment_time_unverifiable"
        : "vat_payment_after_cutoff";
      const reason = transactionDate === null
        ? "SePay confirmed a legacy 8% VAT payment without transaction_date after the 2027 VAT cutoff; staff must reconcile the VAT before creating the order."
        : "SePay captured a legacy 8% VAT payment at or after the 2027-01-01 Vietnam VAT cutoff; staff must reconcile the VAT before creating the order.";
      console.error("[sepay webhook] legacy 8% VAT payment requires accounting review", {
        orderId,
        referenceCode,
        transactionDate,
        transactionDateRaw,
        amount,
        vatRate: frozenVatRate,
      });
      const persisted = await persistPaidNeedsReview(orderId, pending, {
        status: "paid_needs_review",
        reason,
        reasonCode,
        paymentRef: referenceCode,
        transactionDate: transactionDateRaw,
        amount,
        vatRate: frozenVatRate,
        vatBase: pending.vatBase,
        needsAccountingReview: true,
        createdAt: new Date().toISOString(),
      });
      if (!persisted) {
        return failureResponse("COMPLETED_STORE_WRITE_FAILED", 503);
      }
      return successResponse();
    }
    if (!paidBeforeCutoff && transactionDate !== null) {
      // Unreachable (crossedCutoff covers >= cutoff); kept explicit for clarity.
      return failureResponse("VAT_PAYMENT_DATE_UNRESOLVED");
    }
  }

  const hasCoffeeMonthCoupon = pending.coupon?.codes.some(
    (code) => code.trim().toUpperCase() === COFFEE_MONTH_COUPON_CODE,
  );
  if (hasCoffeeMonthCoupon) {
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
      feeLines: [...(pending.coupon?.feeLines ?? []), ...(pending.vatAmount !== undefined ? [{ name: vatFeeName(pending.vatRate ?? frozenVatRate ?? 8), total: String(pending.vatAmount), tax_status: "none" as const }] : [])],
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
        ...(pending.vatAmount !== undefined
          ? [
              { key: "_epic_vat_rate", value: String(pending.vatRate ?? frozenVatRate ?? 8) },
              { key: "_epic_vat_base", value: String(pending.vatBase ?? 0) },
              { key: "_epic_vat_amount", value: String(pending.vatAmount) },
            ]
          : []),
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
    vatRate: pending.vatRate ?? frozenVatRate ?? undefined,
    vatBase: pending.vatBase,
    vatAmount: pending.vatAmount,
    total: pending.amount,
    confirmedAt,
  });

  return successResponse();
}
