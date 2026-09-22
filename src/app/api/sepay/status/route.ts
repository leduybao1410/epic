import { NextResponse } from "next/server";
import { getCompletedOrder, peekPendingOrder } from "@/lib/pendingOrders";

/**
 * Polled by the checkout page while a SePay QR is on screen. Never touches
 * WooCommerce or ViettelPost itself — it only reports whatever `/api/sepay/webhook`
 * has (or hasn't) written yet.
 */
export async function GET(request: Request) {
  const orderId = new URL(request.url).searchParams.get("orderId");
  if (!orderId) {
    return NextResponse.json({ error: "orderId is required" }, { status: 400 });
  }

  const completed = await getCompletedOrder(orderId);
  if (completed) {
    return NextResponse.json(completed);
  }

  const pending = await peekPendingOrder(orderId);
  if (pending) {
    return NextResponse.json({ status: "pending" });
  }

  // Neither record exists: either the QR expired (TTL passed) or the
  // orderId was never issued.
  return NextResponse.json({ status: "expired" });
}
