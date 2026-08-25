import { NextResponse } from "next/server";
import { readSessionCookie } from "@/lib/auth";
import {
  WholesaleOrdersApiError,
  WholesaleOrdersConfigError,
  listWholesaleProducts,
} from "@/lib/wholesaleOrders";

/**
 * Eligible wholesale products (+ prices) for the signed-in customer. The
 * session is the only credential the client presents; the route derives the
 * identity from it and the plugin resolves/validates it via the shared secret.
 */
export async function GET() {
  const session = await readSessionCookie();
  if (!session) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  try {
    const products = await listWholesaleProducts({ sub: session.sub, email: session.email });
    return NextResponse.json({ products });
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
