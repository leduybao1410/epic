import { NextRequest, NextResponse } from "next/server";
import { GOOGLE_CUSTOMER_REVIEWS_COOKIE, readGoogleCustomerReviewsReceipt } from "@/lib/google-customer-reviews.server";

const MERCHANT_ID = 5869850579;

export async function GET(request: NextRequest) {
  const orderNumber = new URL(request.url).searchParams.get("orderNumber")?.trim() ?? "";
  const receipt = await readGoogleCustomerReviewsReceipt(
    request.cookies.get(GOOGLE_CUSTOMER_REVIEWS_COOKIE)?.value,
  );

  if (!receipt || !orderNumber || receipt.orderNumber !== orderNumber) {
    return NextResponse.json(
      { error: "Confirmed order review details are unavailable." },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.json(
    {
      merchant_id: MERCHANT_ID,
      order_id: receipt.orderNumber,
      email: receipt.email,
      delivery_country: "VN",
      estimated_delivery_date: receipt.estimatedDeliveryDate,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
