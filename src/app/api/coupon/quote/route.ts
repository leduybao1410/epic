import { recordStorefrontVisit, withWordPressFlow } from "@/lib/wordpress-traffic";
import { NextResponse } from "next/server";
import { cartSubtotal, InvalidCartError, resolveCartLines, type CartLine } from "@/lib/cart";
import { ProductsUnavailableError } from "@/lib/products";
import { CouponQuoteApiError, CouponQuoteConfigError, quoteCoupon } from "@/lib/coupon";

/**
 * Public-facing preview endpoint the checkout page calls as the customer
 * types a coupon code (or silently, with no code, to check for auto-apply
 * eligibility) — keeps `EPIC_COUPON_SHARED_SECRET` server-side and never
 * trusts client-supplied prices: cart lines are re-resolved against the
 * live product catalog here, same as every checkout route does, before
 * being handed to the plugin's quote endpoint.
 *
 * This is a PREVIEW only. `/api/checkout` and `/api/sepay/checkout` each
 * call `quoteCoupon()` again themselves right before actually creating an
 * order/pending record — never trust a discount amount that flowed back
 * through the browser.
 *
 * No Turnstile gate here (unlike the order-creation routes): this endpoint
 * never creates an order or moves money, and re-quoting on every keystroke/
 * cart change would make a per-call Turnstile token impractical. Worst case
 * of abuse is wasted WooCommerce REST calls, not a fraud vector.
 */

type CouponQuoteRequestBody = {
  code?: string;
  customer?: { email?: string; phone?: string };
  items: CartLine[];
};

export async function POST(request: Request) {
  recordStorefrontVisit("cart", false);
  return withWordPressFlow("cart", () => handlePost(request));
}

async function handlePost(request: Request) {
  let body: CouponQuoteRequestBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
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

  try {
    const quote = await quoteCoupon({
      code: body.code,
      email: body.customer?.email,
      phone: body.customer?.phone,
      items: lines.map((l) => ({
        product_id: l.bean.id,
        variation_id: l.variationId,
        quantity: l.quantity,
        unit_price: l.unitPrice,
      })),
    });
    return NextResponse.json({ ...quote, subtotal });
  } catch (err) {
    if (err instanceof CouponQuoteConfigError) {
      return NextResponse.json({ error: err.message }, { status: 500 });
    }
    if (err instanceof CouponQuoteApiError) {
      return NextResponse.json({ error: `Could not check the coupon: ${err.message}` }, { status: 502 });
    }
    throw err;
  }
}
