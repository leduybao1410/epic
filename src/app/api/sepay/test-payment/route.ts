import { NextResponse } from "next/server";
import { buildWebhookAuthHeaderForTesting, SepayConfigError } from "@/lib/sepay";
import { POST as sepayWebhook } from "@/app/api/sepay/webhook/route";

/**
 * DEV-ONLY. Lets the checkout/sepay page simulate a completed transfer
 * without needing a real bank transaction, a reachable public URL, or a call
 * out to SePay's own sandbox — it builds the exact JSON shape SePay's
 * webhook docs describe and calls `/api/sepay/webhook`'s own POST handler
 * in-process, with the same `Authorization: Apikey ...` header SePay itself
 * would send. This exercises the real verification + claim + order-creation
 * code path, just without a network hop.
 *
 * This is a *local* simulation, not a substitute for testing against SePay's
 * own sandbox — once the site is deployed somewhere SePay can reach (or
 * you're tunnelling localhost with something like ngrok), also use
 * my.sepay.vn → Test mode → Transactions → Simulate to exercise the real
 * end-to-end delivery (SePay's servers calling your webhook), including its
 * retry/alerting behavior. See the README's SePay sandbox section.
 *
 * Disabled outside development so it can never be reachable once deployed.
 */
export async function POST(request: Request) {
  if (process.env.NODE_ENV === "production") {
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

  let authorization: string;
  try {
    authorization = buildWebhookAuthHeaderForTesting();
  } catch (err) {
    if (err instanceof SepayConfigError) {
      return NextResponse.json({ error: err.message }, { status: 500 });
    }
    throw err;
  }

  const simulatedWebhookRequest = new Request("http://localhost/api/sepay/webhook", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: authorization,
    },
    body: JSON.stringify({
      id: Date.now(),
      gateway: "TestBank",
      transactionDate: new Date().toISOString().slice(0, 19).replace("T", " "),
      accountNumber: "SIMULATED",
      subAccount: "",
      code: orderId,
      content: orderId,
      transferType: "in",
      description: `[local test-payment] ${orderId}`,
      transferAmount: Math.round(amount),
      accumulated: 0,
      referenceCode: `LOCALTEST${Date.now()}`,
    }),
  });

  const webhookResponse = await sepayWebhook(simulatedWebhookRequest);
  const data = await webhookResponse.json().catch(() => null);

  if (!webhookResponse.ok || !data?.success) {
    return NextResponse.json(
      { error: data?.error ?? `Simulated webhook call failed (HTTP ${webhookResponse.status})` },
      { status: 502 },
    );
  }

  return NextResponse.json({ ok: true });
}
