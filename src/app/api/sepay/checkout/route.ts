import { recordStorefrontVisit, withWordPressFlow } from "@/lib/wordpress-traffic";
import { parseInvoiceDetails, resolveRetailVat } from "@/lib/retail-vat";
import { hasCoffeePreparationOptions } from "@/lib/product-preparation";
import { NextResponse } from "next/server";
import { calculateFee, VtpApiError, VtpConfigError } from "@/lib/viettelpost";
import {
  cartSubtotal,
  cartWeightGrams,
  isBulkFreeShippingEligible,
  InvalidCartError,
  resolveCartLines,
  type CartLine,
} from "@/lib/cart";
import { COFFEE_MONTH_COUPON_CODE, isCoffeeMonthCampaignActive } from "@/lib/coffee-month-campaign";
import { ProductsUnavailableError } from "@/lib/products";
import { sanitizeCampaignAttribution } from "@/lib/attribution";
import { sanitizePromotionExposure } from "@/lib/promotion";
import {
  formatDeliveryAddress,
  InvalidAddressError,
  normalizeCheckoutAddress,
  UnresolvableAddressError,
  type CheckoutAddressInput,
} from "@/lib/viettelpost-address";
import { buildCheckoutForm, generateSepayOrderId, getCallbackBaseUrl, SepayConfigError } from "@/lib/sepay";
import {
  PENDING_ORDER_TTL_SECONDS,
  PendingOrderStoreApiError,
  PendingOrderStoreConfigError,
  putPendingOrder,
} from "@/lib/pendingOrders";
import { verifyTurnstileForRequest } from "@/lib/turnstile";
import { CouponQuoteApiError, CouponQuoteConfigError, couponLinesFromQuote, feeLinesFromQuote, quoteCoupon } from "@/lib/coupon";
import { DEFAULT_LOCALE, isSupportedLocale } from "@/i18n/paths";
import { readSessionCookie } from "@/lib/auth";
import { isValidVnPhone } from "@/lib/phone";
import { sanitizeShippingNote } from "@/lib/shippingNote";
import { isGoogleCustomerReviewsEmail } from "@/lib/google-customer-reviews";
import { setSepayGoogleCustomerReviewsContext } from "@/lib/google-customer-reviews.server";

/**
 * Starts a SePay-paid checkout. Unlike `/api/checkout` (COD), this route
 * NEVER creates a WooCommerce order — it only computes the total, builds the
 * signed SePay gateway checkout form, and stashes the checkout payload in the
 * pending-order store. The WooCommerce order is created exactly once, from
 * `/api/sepay/webhook`, only after SePay's IPN confirms the payment actually
 * happened.
 */

type SepayCheckoutRequestBody = {
  customer: { name: string; phone: string; email?: string };
  address: CheckoutAddressInput;
  items: CartLine[];
  /** Optional customer-typed coupon code — validated/priced here and FROZEN into the pending order; see the coupon-quoting block below and PendingOrderCoupon in lib/pendingOrders.ts. */
  couponCode?: string;
  attribution?: unknown;
  /** Last promotion seen before checkout — sanitized and frozen into the pending record. */
  promotion?: unknown;
  /** Anonymous PostHog distinct id, only present when analytics was consented. */
  analyticsId?: string;
  turnstileToken?: string;
  /** Locale the customer is checking out in — used to build the gateway's return URLs so SePay sends the browser back to the right language. */
  locale?: string;
  /**
   * Optional customer delivery note. Sanitized here and FROZEN into the
   * pending record; the webhook stores it as the order's native
   * `customer_note`.
   */
  shippingNote?: string;
  invoiceRequested?: boolean;
  invoiceDetails?: unknown;
  /** VAT rate the customer quoted/confirmed in checkout; re-checked server-side. */
  vatRate?: number | string;
  expectedVatRate?: number | string;
  quotedVatRate?: number | string;
};

function isNonEmptyString(v: unknown): v is string {
  return typeof v === "string" && v.trim().length > 0;
}

function requestedVatRate(body: SepayCheckoutRequestBody): number | undefined {
  const raw = body?.expectedVatRate ?? body?.quotedVatRate ?? body?.vatRate;
  if (raw === undefined || raw === null || raw === "") return undefined;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export async function POST(request: Request) {
  recordStorefrontVisit("checkout", false);
  return withWordPressFlow("checkout", () => handlePost(request));
}

async function handlePost(request: Request) {
  let body: SepayCheckoutRequestBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  let invoice;
  try { invoice = parseInvoiceDetails(body?.invoiceRequested, body?.invoiceDetails); }
  catch { return NextResponse.json({ error: "Invalid invoice details" }, { status: 400 }); }

  // Block automated submissions first — Turnstile verification happens
  // before any field validation below. A bot that reaches this route could
  // burn pending-order rows / QR codes without paying, so gate it.
  const gate = await verifyTurnstileForRequest(body?.turnstileToken, request);
  if (!gate.ok) {
    return gate.response;
  }

  const { customer } = body ?? {};
  if (!customer || !isNonEmptyString(customer.name) || !isNonEmptyString(customer.phone) || !isValidVnPhone(customer.phone)) {
    return NextResponse.json(
      { error: "Customer name and a valid phone number (10 digits, starting with 0) are required" },
      { status: 400 },
    );
  }


  if (!isNonEmptyString(customer.email) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email.trim())) {
    return NextResponse.json({ error: "A valid email address is required" }, { status: 400 });
  }
  // Normalize the customer's post-merger 2-tier address (province + ward),
  // same as the COD route. This is what gets stashed on the pending order and
  // later becomes the WooCommerce order + shipment.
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
  const weightGrams = cartWeightGrams(lines);

  // Never trust a client-computed fee — same rule as the COD checkout route.
  // The only non-coupon free-shipping rule is the >=10kg bulk-order rule.
  const standardFreeShipping = isBulkFreeShippingEligible(weightGrams);

  // The real ViettelPost-quoted fee is still stashed on the pending order
  // (when ViettelPost could quote one) so the webhook's order note has it for
  // staff reference.
  let realShippingFee: number | undefined;
  let shippingBreakdown: { base: number; fuel: number; vat: number; total: number } | undefined;
  let shippingService: string | undefined;
  try {
    const fee = await calculateFee({
      receiverProvinceName: address.provinceName,
      receiverAddress: formatDeliveryAddress(address),
      insuranceValue: subtotal,
      items: lines.map((l) => ({
        name: l.bean.name,
        quantity: l.quantity,
        weightGrams: l.unitWeightGrams,
      })),
    });
    realShippingFee = fee.total;
    shippingBreakdown = fee.breakdown;
    shippingService = fee.service;
  } catch (err) {
    if (err instanceof VtpConfigError) {
      return NextResponse.json({ error: err.message }, { status: 500 });
    }
    if (err instanceof VtpApiError) {
      if (!standardFreeShipping && !isCoffeeMonthCampaignActive()) {
        return NextResponse.json(
          { error: `Could not calculate shipping for this address: ${err.message}` },
          { status: 422 },
        );
      }
      // Order already qualifies for free shipping either way — same
      // tolerance as the COD checkout route: a ViettelPost quote failure
      // (most likely a bulk order's weight exceeding ViettelPost's standard
      // parcel limits) doesn't need to block it. realShippingFee stays
      // undefined.
    } else {
      throw err;
    }
  }

  // Coupon quoting — same fail-open-when-no-code / fail-closed-when-typed
  // policy as the COD route (see its comment for the full rationale). This
  // is the ONLY point in the SePay flow where the coupon is evaluated
  // against live state: the result is FROZEN into the pending order below
  // and the webhook applies it unchanged, whenever the transfer actually
  // lands — it does not re-check the coupon at that point. The QR amount
  // shown to the customer must exactly match `pending.amount`, so this has
  // to happen before the QR is built, not after.
  let couponResult: Awaited<ReturnType<typeof quoteCoupon>>;
  try {
    couponResult = await quoteCoupon({
      code: body.couponCode,
      email: customer.email,
      phone: customer.phone,
      items: lines.map((l) => ({
        product_id: l.bean.id,
        variation_id: l.variationId,
        quantity: l.quantity,
        unit_price: l.unitPrice,
      })),
    });
  } catch (err) {
    if (body.couponCode && (err instanceof CouponQuoteConfigError || err instanceof CouponQuoteApiError)) {
      return NextResponse.json({ error: `Could not apply the coupon: ${err.message}` }, { status: 502 });
    }
    if (err instanceof CouponQuoteConfigError || err instanceof CouponQuoteApiError) {
      console.error("[sepay checkout] coupon quote failed with no code typed — proceeding without a discount", err);
      couponResult = { valid: true, message: null, items: [], discountAmount: 0, freeShipping: false };
    } else {
      throw err;
    }
  }
  if (body.couponCode && !couponResult.valid) {
    return NextResponse.json({ error: couponResult.message ?? "This coupon code is not valid." }, { status: 400 });
  }
  const campaignCouponApplied = couponResult.items.some(
    (item) => item.code.trim().toUpperCase() === COFFEE_MONTH_COUPON_CODE,
  );
  if (isCoffeeMonthCampaignActive() && !campaignCouponApplied) {
    return NextResponse.json(
      { error: "The FREESHIP offer could not be applied. Please try again shortly." },
      { status: 503 },
    );
  }
  const freeShipping = standardFreeShipping || couponResult.freeShipping;
  const shippingFee = freeShipping ? 0 : (realShippingFee as number);
  const discountAmount = couponResult.discountAmount;

  const { vatRate, vatBase, vatAmount, total } = resolveRetailVat(subtotal, discountAmount, shippingFee);

  // Same stale-quote guard as COD: if the VAT cutoff passed while the form was
  // open, no signed gateway form / pending record is minted at the old rate.
  const quotedRate = requestedVatRate(body);
  if (quotedRate !== undefined && quotedRate !== vatRate) {
    return NextResponse.json(
      {
        error: "The VAT rate for this order has changed. Please review the updated total and confirm again.",
        code: "VAT_RATE_CHANGED",
        stale: true,
        quotedVatRate: quotedRate,
        currentVatRate: vatRate,
        vatRate,
        vatBase,
        vatAmount,
        subtotal,
        shippingFee,
        discountAmount,
        total,
      },
      { status: 409 },
    );
  }

  const orderId = generateSepayOrderId();

  // Optional customer delivery note — sanitized at checkout time and frozen
  // into the pending record (like the coupon quote), applied when the webhook
  // creates the real order.
  const customerNote = sanitizeShippingNote(body.shippingNote);

  // 1) Build the signed SePay gateway checkout form. The customer's browser
  //    POSTs this to SePay, which redirects to its hosted payment page (bank
  //    transfer / NAPAS / card — all methods the merchant account has
  //    enabled). No payment_method is locked in here on purpose: let the
  //    customer choose on SePay's page. The return URLs all come back to the
  //    same waiting page (`/checkout/sepay`) which polls status and shows the
  //    outcome; never trust the redirect itself — the IPN is the only
  //    confirmation that counts (see /api/sepay/webhook).
  const locale = isSupportedLocale(body.locale) ? body.locale : DEFAULT_LOCALE;
  const callbackBase = getCallbackBaseUrl();
  const returnPath = `/${locale}/checkout/sepay?orderId=${encodeURIComponent(orderId)}`;
  let form: ReturnType<typeof buildCheckoutForm>;
  try {
    form = buildCheckoutForm({
      orderInvoiceNumber: orderId,
      amount: total,
      orderDescription: `EPIC order ${orderId}`,
      successUrl: `${callbackBase}${returnPath}&status=success`,
      errorUrl: `${callbackBase}${returnPath}&status=error`,
      cancelUrl: `${callbackBase}${returnPath}&status=cancel`,
      customerId: customer.phone,
    });
  } catch (err) {
    if (err instanceof SepayConfigError) {
      return NextResponse.json({ error: err.message }, { status: 500 });
    }
    throw err;
  }

  // 2) Stash everything the webhook will need to actually place the order.
  //    This is the ONLY place checkout data is persisted for a SePay
  //    payment — the WooCommerce order itself is created later, on webhook.
  const session = await readSessionCookie();
  if (campaignCouponApplied && !isCoffeeMonthCampaignActive()) {
    return NextResponse.json(
      { error: "The FREESHIP offer ended while checkout was processing. Please refresh your cart." },
      { status: 409 },
    );
  }
  const createdAt = Date.now();
  try {
    await putPendingOrder({
      orderId,
      amount: total,
      vatRate, vatBase, vatAmount, invoice,
      locale,
      subtotal,
      shippingFee,
      realShippingFee,
      shippingBreakdown,
      shippingService,
      coupon:
        couponResult.items.length > 0
          ? {
              couponLines: couponLinesFromQuote(couponResult),
              feeLines: feeLinesFromQuote(couponResult),
              discountAmount,
              codes: couponResult.items.map((i) => i.code),
            }
          : undefined,
      attribution: sanitizeCampaignAttribution(body.attribution),
      promotion: sanitizePromotionExposure(body.promotion) ?? undefined,
      analyticsId:
        typeof body.analyticsId === "string" && /^[A-Za-z0-9-]{8,64}$/.test(body.analyticsId)
          ? body.analyticsId
          : undefined,
      lineItems: lines.map((l) => ({
        product_id: l.bean.id,
        variation_id: l.variationId,
        name: l.bean.name,
        quantity: l.quantity,
        total: String(l.lineTotal),
        meta_data: [
          ...(hasCoffeePreparationOptions(l.bean) ? [
            { key: "Phân loại", value: l.grindLabel },
            { key: "Kiểu rang", value: l.roastingLabel },
          ] : []),
          { key: "Trọng lượng", value: l.packLabel },
        ],
      })),
      billing: {
        first_name: customer.name,
        phone: customer.phone,
        email: customer.email,
        address_1: address.streetAddress,
        address_2: address.wardName,
        city: address.wardName,
        state: address.provinceName,
        country: "VN",
      },
      shipping: {
        first_name: customer.name,
        phone: customer.phone,
        address_1: address.streetAddress,
        address_2: address.wardName,
        city: address.wardName,
        state: address.provinceName,
        country: "VN",
      },
      customerId: session?.wcCustomerId ?? undefined,
      customerNote: customerNote || undefined,
      vtp: {
        receiverProvinceName: address.provinceName,
        receiverAddress: formatDeliveryAddress(address),
        items: lines.map((l) => ({
          name: l.bean.name,
          quantity: l.quantity,
          weightGrams: l.unitWeightGrams,
        })),
      },
      createdAt,
    });
  } catch (err) {
    if (err instanceof PendingOrderStoreConfigError) {
      return NextResponse.json({ error: err.message }, { status: 500 });
    }
    if (err instanceof PendingOrderStoreApiError) {
      // Most likely cause: the epic-payment-store WordPress plugin isn't
      // installed/activated, or its REST routes aren't registered yet. The
      // signed checkout form was already built above — but sending the
      // customer to SePay without a pending record behind it would just look
      // like a broken payment (nothing to confirm), so fail the whole request
      // instead.
      return NextResponse.json(
        {
          error: `Could not save the pending order — is the epic-payment-store WordPress plugin installed and configured? (${err.message})`,
        },
        { status: 502 },
      );
    }
    throw err;
  }

  const response = NextResponse.json({
    orderId,
    form: { action: form.action, fields: form.fields },
    subtotal,
    shippingFee,
    discountAmount,
    vatBase, vatAmount, vatRate,
    couponCodes: couponResult.items.map((i) => i.code),
    total,
    expiresInSeconds: PENDING_ORDER_TTL_SECONDS,
  });
  if (isGoogleCustomerReviewsEmail(customer.email)) {
    await setSepayGoogleCustomerReviewsContext(
      response,
      { orderId, email: customer.email.trim() },
      createdAt,
    );
  }
  return response;
}
