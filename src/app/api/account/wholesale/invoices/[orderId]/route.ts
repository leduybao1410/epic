import { readSessionCookie } from "@/lib/auth";
import {
  WholesaleOrdersApiError,
  WholesaleOrdersConfigError,
  getWholesaleInvoice,
} from "@/lib/wholesaleOrders";

/**
 * GET /api/account/wholesale/invoices/:orderId — streams the signed-in user's
 * invoice for one of their wholesale orders. The plugin serves the file only
 * to the order's owner (identity resolved from the session server-side), so
 * this route just decodes the base64 payload and returns it as a file. A 404
 * (no invoice / not their order) mirrors back as 404.
 */
export async function GET(
  _request: Request,
  ctx: { params: Promise<{ orderId: string }> },
) {
  const session = await readSessionCookie();
  if (!session) {
    return new Response("Not signed in.", { status: 401 });
  }

  const { orderId } = await ctx.params;
  const numeric = Number(orderId);
  if (!Number.isFinite(numeric) || numeric < 1) {
    return new Response("Invalid order id.", { status: 400 });
  }

  try {
    const invoice = await getWholesaleInvoice(
      { sub: session.sub, email: session.email },
      numeric,
    );

    const buffer = Buffer.from(invoice.data_base64, "base64");
    const safeName = (invoice.filename || `invoice-${orderId}`).replace(/[^\w.\-]+/g, "_");

    return new Response(buffer, {
      headers: {
        "Content-Type": invoice.mime || "application/octet-stream",
        "Content-Disposition": `inline; filename="${safeName}"`,
        "Content-Length": String(buffer.length),
      },
    });
  } catch (err) {
    if (err instanceof WholesaleOrdersConfigError) {
      return new Response(err.message, { status: 500 });
    }
    if (err instanceof WholesaleOrdersApiError) {
      return new Response(err.message, { status: err.status ?? 502 });
    }
    throw err;
  }
}
