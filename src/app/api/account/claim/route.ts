import { NextResponse } from "next/server";
import { readSessionCookie } from "@/lib/auth";
import { AccountApiError, AccountApiConfigError, claimOrder, type ClaimResult } from "@/lib/account";

type ClaimRequestBody = {
  orderCode?: string;
  email?: string;
  phone?: string;
};

/**
 * Claims an order into the signed-in account: order code + email/phone.
 * The plugin decodes the unguessable EPIC- code and verifies the email/phone
 * against the order's billing address before linking — so a code alone is not
 * enough to attach an order to someone else's account.
 */
export async function POST(request: Request) {
  const session = await readSessionCookie();
  if (!session) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  let body: ClaimRequestBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const orderCode = body.orderCode?.trim().toUpperCase() ?? "";
  const email = body.email?.trim().toLowerCase() ?? "";
  const phone = body.phone?.trim() ?? "";

  if (!orderCode) {
    return NextResponse.json({ error: "Order code is required." }, { status: 400 });
  }
  if (!email && !phone) {
    return NextResponse.json(
      { error: "Email or phone is required to verify ownership." },
      { status: 400 },
    );
  }

  try {
    const result: ClaimResult = await claimOrder(session.sub, { orderCode, email, phone });
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof AccountApiConfigError) {
      return NextResponse.json({ error: err.message }, { status: 500 });
    }
    if (err instanceof AccountApiError) {
      // 404 = no order for that code; 403 = email/phone didn't match. Keep the
      // status so the client can show the right message.
      return NextResponse.json({ error: err.message }, { status: err.status ?? 502 });
    }
    throw err;
  }
}
