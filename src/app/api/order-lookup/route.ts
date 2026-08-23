import { NextResponse } from "next/server";
import { lookupOrder, OrderLookupApiError, OrderLookupConfigError } from "@/lib/orderLookup";

/**
 * Proxy for the /track page: a customer's order code in, status + shipping
 * info out. Never passes the shared secret to the browser — this route holds
 * it server-side and forwards to the epic-order-codes WordPress plugin.
 *
 * A code that isn't ours (doesn't start with the EPIC- prefix) is rejected
 * here without a round trip, so junk input never hits WordPress.
 */
const CODE_PREFIX = "EPIC-";

export async function GET(request: Request) {
  const code = (new URL(request.url).searchParams.get("code") ?? "").trim().toUpperCase();

  if (!code || !code.startsWith(CODE_PREFIX)) {
    return NextResponse.json(
      { found: false, error: "Enter your order code (e.g. EPIC-ZPXE57)." },
      { status: 400 },
    );
  }

  try {
    const result = await lookupOrder(code);
    if (!result.found) {
      return NextResponse.json({ found: false }, { status: 404 });
    }
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof OrderLookupConfigError) {
      return NextResponse.json(
        { found: false, error: "Order lookup is not configured." },
        { status: 500 },
      );
    }
    if (err instanceof OrderLookupApiError) {
      return NextResponse.json(
        { found: false, error: "Could not look up this order right now. Please try again shortly." },
        { status: 502 },
      );
    }
    throw err;
  }
}
