import { NextResponse } from "next/server";
import { calculateFee, GhnApiError, GhnConfigError } from "@/lib/ghn";
import {
  cartSubtotal,
  isFreeShippingEligible,
  InvalidCartError,
  resolveCartLines,
  type CartLine,
} from "@/lib/cart";
import { getFreeShippingMinSubtotal } from "@/lib/woocommerce";
import { ProductsUnavailableError } from "@/lib/products";
import {
  InvalidAddressError,
  normalizeCheckoutAddress,
  UnresolvableAddressError,
  type CheckoutAddressInput,
} from "@/lib/ghn-address";
import { buildQrImageUrl, generateSepayOrderId, requireMerchantConfig, SepayConfigError } from "@/lib/sepay";
import {
  PENDING_ORDER_TTL_SECONDS,
  PendingOrderStoreApiError,
  PendingOrderStoreConfigError,
  putPendingOrder,
} from "@/lib/pendingOrders";
import { verifyTurnstileForRequest } from "@/lib/turnstile";

/**
 * Starts a SePay-paid checkout. Unlike `/api/checkout` (COD), this route
 * NEVER creates a WooCommerce order — it only computes the total, builds a
 * QR image URL, and stashes the checkout payload in the pending-order store.
 * The WooCommerce order is created exactly once, from `/api/sepay/webhook`,
 * only after SePay confirms the transfer actually happened.
 */

type SepayCheckoutRequestBody = {
  customer: { name: string; phone: string; email?: string };
  address: CheckoutAddressInput;
  items: CartLine[];
  turnstileToken?: string;
};

function isNonEmptyString(v: unknown): v is string {
  return typeof v === "string" && v.trim().length > 0;
}

export async function POST(request: Request) {
  let body: SepayCheckoutRequestBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  // Block automated submissions first — Turnstile verification happens
  // before any field validation below. A bot that reaches this route could
  // burn pending-order rows / QR codes without paying, so gate it.
  const gate = await verifyTurnstileForRequest(body?.turnstileToken, request);
  if (!gate.ok) {
    return gate.response;
  }

  const { customer } = body ?? {};
  if (!customer || !isNonEmptyString(customer.name) || !isNonEmptyString(customer.phone)) {
    return NextResponse.json({ error: "Customer name and phone are required" }, { status: 400 });
  }

  // Normalize the customer's address (old 3-tier or new 2-tier structure) to
  // GHN's old numeric codes, same as the COD route. This is what gets stashed
  // on the pending order and later becomes the WooCommerce order + shipment.
  let address;
  try {
    address = await normalizeCheckoutAddress(body?.address);
  } catch (err) {
    if (err instanceof InvalidAddressError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    if (err instanceof UnresolvableAddressError) {
      return NextResponse.json({ error: err.message }, { status: 422 });
    }
    throw err;
  }

  let lines;
  try {
    lines = await resolveCartLines(body.items);
  } catch (err) {
    if (err instanceof InvalidCartError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    if (err instanceof ProductsUnavailableError) {
      return NextResponse.json(
        { error: "Couldn't reach the live product catalog. Please try again shortly." },
        { status: 503 },
      );
    }
    throw err;
  }
  const subtotal = cartSubtotal(lines);

  // Never trust a client-computed fee — same rule as the COD checkout route.
  // The free-shipping threshold is fetched alongside the GHN fee quote —
  // an independent, admin-editable WooCommerce settings read, no reason to
  // serialize the two.
  let realShippingFee: number;
  let freeShippingThreshold: number;
  try {
    const [fee, threshold] = await Promise.all([
      calculateFee({
        toDistrictId: address.districtId,
        toWardCode: address.wardCode,
        insuranceValue: subtotal,
        items: lines.map((l) => ({
          name: l.bean.name,
          quantity: l.quantity,
          weightGrams: l.unitWeightGrams,
        })),
      }),
      getFreeShippingMinSubtotal(),
    ]);
    realShippingFee = fee.total;
    freeShippingThreshold = threshold;
  } catch (err) {
    if (err instanceof GhnConfigError) {
      return NextResponse.json({ error: err.message }, { status: 500 });
    }
    if (err instanceof GhnApiError) {
      return NextResponse.json(
        { error: `Could not calculate shipping for this address: ${err.message}` },
        { status: 422 },
      );
    }
    throw err;
  }

  // Free shipping over the threshold — same rule as the COD checkout route.
  // The real GHN-quoted fee is still stashed on the pending order so the
  // webhook's order note has it for staff reference.
  const shippingFee = isFreeShippingEligible(subtotal, freeShippingThreshold) ? 0 : realShippingFee;

  const total = subtotal + shippingFee;
  const orderId = generateSepayOrderId();

  // 1) Build the SePay/VietQR QR image URL. This is a pure string builder —
  //    no network call, so unlike the old VietQR flow there's no "could not
  //    reach the QR provider" failure mode to handle here at all.
  let qrImage: string;
  let bankCode: string, bankAccount: string, accountName: string;
  try {
    const merchant = requireMerchantConfig();
    bankCode = merchant.bankCode;
    bankAccount = merchant.bankAccount;
    accountName = merchant.accountName;
    qrImage = buildQrImageUrl({ orderId, amount: total });
  } catch (err) {
    if (err instanceof SepayConfigError) {
      return NextResponse.json({ error: err.message }, { status: 500 });
    }
    throw err;
  }

  // 2) Stash everything the webhook will need to actually place the order.
  //    This is the ONLY place checkout data is persisted for a SePay
  //    payment — the WooCommerce order itself is created later, on webhook.
  try {
    await putPendingOrder({
      orderId,
      amount: total,
      subtotal,
      shippingFee,
      realShippingFee,
      lineItems: lines.map((l) => ({
        product_id: l.bean.id,
        variation_id: l.variationId,
        name: l.bean.name,
        quantity: l.quantity,
        total: String(l.lineTotal),
        meta_data: [
          { key: "Phân loại", value: l.grindLabel },
          { key: "Trọng lượng", value: l.packLabel },
        ],
      })),
      billing: {
        first_name: customer.name,
        phone: customer.phone,
        email: customer.email,
        address_1: address.streetAddress,
        address_2: address.wardName,
        city: address.districtName,
        state: address.provinceName,
        country: "VN",
      },
      shipping: {
        first_name: customer.name,
        phone: customer.phone,
        address_1: address.streetAddress,
        address_2: address.wardName,
        city: address.districtName,
        state: address.provinceName,
        country: "VN",
      },
      ghn: {
        toDistrictId: address.districtId,
        toWardCode: address.wardCode,
        items: lines.map((l) => ({
          name: l.bean.name,
          quantity: l.quantity,
          weightGrams: l.unitWeightGrams,
        })),
      },
      createdAt: Date.now(),
    });
  } catch (err) {
    if (err instanceof PendingOrderStoreConfigError) {
      return NextResponse.json({ error: err.message }, { status: 500 });
    }
    if (err instanceof PendingOrderStoreApiError) {
      // Most likely cause: the epic-payment-store WordPress plugin isn't
      // installed/activated, or its REST routes aren't registered yet. A
      // real QR was already built above — but showing it without a pending
      // record behind it would just look like a broken payment (immediate
      // "expired"), so fail the whole request instead.
      return NextResponse.json(
        {
          error: `Could not save the pending order — is the epic-payment-store WordPress plugin installed and configured? (${err.message})`,
        },
        { status: 502 },
      );
    }
    throw err;
  }

  return NextResponse.json({
    orderId,
    qrImage,
    bankCode,
    bankAccount,
    accountName,
    transferMessage: orderId,
    subtotal,
    shippingFee,
    total,
    expiresInSeconds: PENDING_ORDER_TTL_SECONDS,
  });
}
