import { NextResponse } from "next/server";
import { readSessionCookie } from "@/lib/auth";
import { AccountApiError, AccountApiConfigError, getOrder } from "@/lib/account";
import { ProductsUnavailableError } from "@/lib/products";
import { buildReorderLines } from "@/lib/reorder";

/**
 * Resolves a linked order's line items into cart-ready lines so the account
 * page's "Reorder" button can drop them straight back into the bag. Session-
 * gated; the order must belong to the signed-in account (the plugin returns
 * 404 otherwise, mirrored here).
 */
export async function POST(_request: Request, ctx: { params: Promise<{ orderId: string }> }) {
  const session = await readSessionCookie();
  if (!session) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  const { orderId } = await ctx.params;
  const numeric = Number(orderId);
  if (!Number.isFinite(numeric) || numeric < 1) {
    return NextResponse.json({ error: "Invalid order id." }, { status: 400 });
  }

  let detail;
  try {
    detail = await getOrder(session.sub, numeric);
  } catch (err) {
    if (err instanceof AccountApiConfigError) {
      return NextResponse.json({ error: err.message }, { status: 500 });
    }
    if (err instanceof AccountApiError) {
      return NextResponse.json({ error: err.message }, { status: err.status ?? 502 });
    }
    throw err;
  }

  try {
    const result = await buildReorderLines(detail);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof ProductsUnavailableError) {
      return NextResponse.json(
        { error: "Couldn't reach the live product catalog. Please try again shortly." },
        { status: 503 },
      );
    }
    throw err;
  }
}
