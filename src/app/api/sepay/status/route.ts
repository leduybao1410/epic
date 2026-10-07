import { NextRequest, NextResponse } from "next/server";
import { getCompletedOrder, peekPendingOrder } from "@/lib/pendingOrders";
import { estimateGoogleCustomerReviewsDeliveryDate, isGoogleCustomerReviewsEmail } from "@/lib/google-customer-reviews";
import {
  clearGoogleCustomerReviewsCookies,
  readSepayGoogleCustomerReviewsContext,
  SEPAY_GCR_CONTEXT_COOKIE,
  setGoogleCustomerReviewsCookie,
} from "@/lib/google-customer-reviews.server";

/**
 * Polled by the checkout page while a SePay QR is on screen. Never touches
 * WooCommerce or ViettelPost itself — it only reports whatever `/api/sepay/webhook`
 * has (or hasn't) written yet.
 */
export async function GET(request: NextRequest) {
  const orderId = new URL(request.url).searchParams.get("orderId");
  if (!orderId) {
    return NextResponse.json({ error: "orderId is required" }, { status: 400 });
  }

  const completed = await getCompletedOrder(orderId);
  if (completed?.status === "paid") {
    const { confirmedAt, ...publicCompleted } = completed;
    const response = NextResponse.json(publicCompleted, {
      headers: { "Cache-Control": "no-store" },
    });
    const context = await readSepayGoogleCustomerReviewsContext(
      request.cookies.get(SEPAY_GCR_CONTEXT_COOKIE)?.value,
      orderId,
    );
    if (context && confirmedAt && isGoogleCustomerReviewsEmail(context.email)) {
      await setGoogleCustomerReviewsCookie(response, {
        orderNumber: completed.orderNumber,
        email: context.email,
        estimatedDeliveryDate: estimateGoogleCustomerReviewsDeliveryDate(new Date(confirmedAt)),
        confirmedAt,
      });
    } else {
      clearGoogleCustomerReviewsCookies(response);
    }
    return response;
  }
  if (completed) {
    const response = NextResponse.json(completed, {
      headers: { "Cache-Control": "no-store" },
    });
    clearGoogleCustomerReviewsCookies(response);
    return response;
  }

  const pending = await peekPendingOrder(orderId);
  if (pending) {
    return NextResponse.json({ status: "pending" }, { headers: { "Cache-Control": "no-store" } });
  }

  // Neither record exists: either the QR expired (TTL passed) or the
  // orderId was never issued.
  return NextResponse.json({ status: "expired" }, { headers: { "Cache-Control": "no-store" } });
}
