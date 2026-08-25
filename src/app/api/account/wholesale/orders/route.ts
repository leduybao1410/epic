import { NextResponse } from "next/server";
import { readSessionCookie } from "@/lib/auth";
import {
  WholesaleOrdersApiError,
  WholesaleOrdersConfigError,
  listWholesaleOrders,
  submitWholesaleOrder,
} from "@/lib/wholesaleOrders";

/**
 * POST /api/account/wholesale/orders — place a wholesale order. The session
 * identifies the customer; the browser never sends a google_sub/email. The
 * plugin revalidates the whitelist and recomputes every price server-side, so
 * a client can't undercut wholesale prices or order for someone else.
 */
export async function POST(request: Request) {
  const session = await readSessionCookie();
  if (!session) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "A JSON body is required." }, { status: 400 });
  }

  const items = Array.isArray((body as { items?: unknown })?.items) ? (body as { items: { product_id: number; quantity: number }[] }).items : [];
  const note = typeof (body as { note?: unknown })?.note === "string" ? (body as { note: string }).note : "";

  if (items.length === 0) {
    return NextResponse.json({ error: "At least one item is required." }, { status: 400 });
  }

  try {
    const order = await submitWholesaleOrder(
      { sub: session.sub, email: session.email },
      {
        items: items.map((item) => ({
          product_id: Number(item.product_id),
          quantity: Math.max(1, Math.round(Number(item.quantity))),
        })),
        note: note.slice(0, 2000),
      },
    );
    return NextResponse.json({ order }, { status: 201 });
  } catch (err) {
    if (err instanceof WholesaleOrdersConfigError) {
      return NextResponse.json({ error: err.message }, { status: 500 });
    }
    if (err instanceof WholesaleOrdersApiError) {
      return NextResponse.json({ error: err.message }, { status: err.status ?? 502 });
    }
    throw err;
  }
}

/** GET /api/account/wholesale/orders — the customer's wholesale order history. */
export async function GET() {
  const session = await readSessionCookie();
  if (!session) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  try {
    const orders = await listWholesaleOrders({ sub: session.sub, email: session.email });
    return NextResponse.json({ orders });
  } catch (err) {
    if (err instanceof WholesaleOrdersConfigError) {
      return NextResponse.json({ error: err.message }, { status: 500 });
    }
    if (err instanceof WholesaleOrdersApiError) {
      return NextResponse.json({ error: err.message }, { status: err.status ?? 502 });
    }
    throw err;
  }
}
