import { NextResponse } from "next/server";
import { readSessionCookie } from "@/lib/auth";
import { AccountApiError, AccountApiConfigError, getOrder } from "@/lib/account";

/** One linked order's full detail, for the /account/orders/[number] page. */
export async function GET(
  _request: Request,
  ctx: { params: Promise<{ orderId: string }> },
) {
  const session = await readSessionCookie();
  if (!session) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  const { orderId } = await ctx.params;
  const numeric = Number(orderId);
  if (!Number.isFinite(numeric) || numeric < 1) {
    return NextResponse.json({ error: "Invalid order id." }, { status: 400 });
  }

  try {
    const detail = await getOrder(session.sub, numeric);
    return NextResponse.json(detail);
  } catch (err) {
    if (err instanceof AccountApiConfigError) {
      return NextResponse.json({ error: err.message }, { status: 500 });
    }
    if (err instanceof AccountApiError) {
      // 404 from the plugin = "no link to this order" — mirror it so the page
      // can show the order-not-found state.
      return NextResponse.json({ error: err.message }, { status: err.status ?? 502 });
    }
    throw err;
  }
}
