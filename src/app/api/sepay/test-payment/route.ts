import { NextResponse } from "next/server";
import { buildIpnAuthHeaderForTesting, SepayConfigError } from "@/lib/sepay";
import { POST as sepayWebhook } from "@/app/api/sepay/webhook/route";

/**
 * DEV-ONLY. Lets the checkout/sepay page simulate a completed gateway payment
 * without needing to complete a real payment on SePay's hosted page — it
 * builds the exact JSON shape SePay's gateway IPN docs describe and calls
 * `/api/sepay/webhook`'s own POST handler in-process, with the same
 * `X-Secret-Key` header SePay itself would send. This exercises the real
 * verification + claim + order-creation code path, just without a network hop.
 *
 * This is a *local* simulation, not a substitute for testing against SePay's
 * own sandbox — once the site is deployed somewhere SePay can reach (or
 * you're tunnelling localhost with something like ngrok), also complete a
 * real sandbox payment on SePay's hosted page to exercise the real
 * end-to-end delivery, including its retry/alerting behavior.
 *
 * Disabled outside development so it can never be reachable once deployed.
 */
export async function POST(request: Request) {
  if (Boolean(process.env.IS_PRODUCTION)) {
    return NextResponse.json({ error: "Not available in production" }, { status: 404 });
  }

  let body: { orderId?: string; amount?: number };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const orderId = body.orderId;
  const amount = Number(body.amount);
  if (!orderId || !Number.isFinite(amount)) {
    return NextResponse.json({ error: "orderId and amount are required" }, { status: 400 });
  }

  let xSecretKey: string;
  try {
    xSecretKey = buildIpnAuthHeaderForTesting();
  } catch (err) {
    if (err instanceof SepayConfigError) {
      return NextResponse.json({ error: err.message }, { status: 500 });
    }
    throw err;
  }

  const rounded = Math.round(amount);
  const now = Date.now();
  const simulatedIpnRequest = new Request("http://localhost/api/sepay/webhook", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Secret-Key": xSecretKey,
    },
    body: JSON.stringify({
      timestamp: Math.floor(now / 1000),
      notification_type: "ORDER_PAID",
      order: {
        id: `LOCALTEST${now}`,
        order_id: `LOCALTEST${now}`,
        order_status: "CAPTURED",
        order_currency: "VND",
        order_amount: rounded.toFixed(2),
        order_invoice_number: orderId,
        custom_data: [],
        user_agent: "local test-payment",
        ip_address: "127.0.0.1",
        order_description: `[local test-payment] ${orderId}`,
      },
      transaction: {
        id: `LOCALTEST${now}`,
        payment_method: "BANK_TRANSFER",
        transaction_id: `LOCALTEST${now}`,
        transaction_type: "PAYMENT",
        transaction_date: new Date().toISOString().slice(0, 19).replace("T", " "),
        transaction_status: "APPROVED",
        transaction_amount: String(rounded),
        transaction_currency: "VND",
        authentication_status: "AUTHENTICATION_SUCCESSFUL",
        card_number: null,
        card_holder_name: null,
        card_expiry: null,
        card_funding_method: null,
        card_brand: null,
      },
      customer: null,
    }),
  });

  const webhookResponse = await sepayWebhook(simulatedIpnRequest);
  const data = await webhookResponse.json().catch(() => null);

  if (!webhookResponse.ok || !data?.success) {
    return NextResponse.json(
      { error: data?.error ?? `Simulated IPN call failed (HTTP ${webhookResponse.status})` },
      { status: 502 },
    );
  }

  return NextResponse.json({ ok: true });
}
