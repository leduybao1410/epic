import { NextResponse } from "next/server";
import { readSessionCookie } from "@/lib/auth";
import { AccountApiError, AccountApiConfigError, listOrders } from "@/lib/account";

/**
 * Lists the signed-in account's linked orders. The session (a verified Google
 * ID token, minted at sign-in) is the only credential the client presents —
 * the browser never sends a google_sub or email; the route derives it from the
 * session cookie and passes it to the plugin, which double-checks via the
 * shared secret.
 */
export async function GET() {
  const session = await readSessionCookie();
  if (!session) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  try {
    const { orders } = await listOrders(session.sub);
    return NextResponse.json({ orders });
  } catch (err) {
    if (err instanceof AccountApiConfigError) {
      return NextResponse.json({ error: err.message }, { status: 500 });
    }
    if (err instanceof AccountApiError) {
      return NextResponse.json({ error: err.message }, { status: err.status ?? 502 });
    }
    throw err;
  }
}
