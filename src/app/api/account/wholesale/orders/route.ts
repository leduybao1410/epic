import { NextResponse } from "next/server";
import { isWholesaleWeight } from "@/lib/wholesale-weight";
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

  const payload = body as { items?: unknown; revision?: unknown; request_id?: unknown; note?: unknown } | null;
  const { items: rawItems, revision, request_id, note } = payload ?? {};
  if (!Array.isArray(rawItems) || rawItems.length === 0 || rawItems.length > 500 ||
      typeof revision !== "string" || !/^[a-f0-9]{64}$/.test(revision) ||
      typeof request_id !== "string" || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(request_id)) {
    return NextResponse.json({ error: "Invalid wholesale order." }, { status: 400 });
  }

  const items: { product_id: number; weight_grams: number }[] = [];
  const productIds = new Set<number>();
  for (const item of rawItems) {
    const { product_id, weight_grams } = item ?? {};
    if (!Number.isSafeInteger(product_id) || product_id < 1 ||
        !isWholesaleWeight(weight_grams) || productIds.has(product_id)) {
      return NextResponse.json({ error: "Invalid product or weight." }, { status: 400 });
    }
    productIds.add(product_id);
    items.push({ product_id, weight_grams });
  }

  try {
    const order = await submitWholesaleOrder(
      { sub: session.sub, email: session.email },
      {
        items,
        revision,
        request_id,
        note: typeof note === "string" ? note.slice(0, 2000) : "",
      },
    );
    return NextResponse.json({ order }, { status: 201 });
  } catch (err) {
    if (err instanceof WholesaleOrdersConfigError) {
      return NextResponse.json({ error: err.message }, { status: 500 });
    }
    if (err instanceof WholesaleOrdersApiError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status ?? 502 });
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
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status ?? 502 });
    }
    throw err;
  }
}
