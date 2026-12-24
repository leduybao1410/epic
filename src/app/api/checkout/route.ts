import { recordStorefrontVisit, withWordPressFlow } from "@/lib/wordpress-traffic";
import { parseInvoiceDetails, invoiceMetadata, resolveRetailVat, vatFeeName } from "@/lib/retail-vat";
import { hasCoffeePreparationOptions } from "@/lib/product-preparation";
import { after, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { calculateFee, VtpApiError, VtpConfigError } from "@/lib/viettelpost";
import {
  addOrderNote,
  createOrder,
  WooCommerceApiError,
  WooCommerceConfigError,
} from "@/lib/woocommerce";
import {
  cartSubtotal,
  cartWeightGrams,
  formatWeightLabel,
  InvalidCartError,
  isBulkFreeShippingEligible,
  resolveCartLines,
  type CartLine,
} from "@/lib/cart";
import {
  formatDeliveryAddress,
  InvalidAddressError,
  normalizeCheckoutAddress,
  UnresolvableAddressError,
  type CheckoutAddressInput,
} from "@/lib/viettelpost-address";
import { ProductsUnavailableError } from "@/lib/products";
import { formatVnd } from "@/lib/currency";
import { verifyTurnstileForRequest } from "@/lib/turnstile";
import { CouponQuoteApiError, CouponQuoteConfigError, couponLinesFromQuote, feeLinesFromQuote, quoteCoupon } from "@/lib/coupon";
import { readSessionCookie } from "@/lib/auth";
import { isValidVnPhone } from "@/lib/phone";
import { sanitizeShippingNote } from "@/lib/shippingNote";
import { campaignAttributionMetaData } from "@/lib/attribution";
import { promotionMetaData } from "@/lib/promotion";
import { COFFEE_MONTH_COUPON_CODE, isCoffeeMonthCampaignActive } from "@/lib/coffee-month-campaign";
import { DEFAULT_LOCALE, isSupportedLocale } from "@/i18n/paths";
import {
  estimateGoogleCustomerReviewsDeliveryDate,
  isGoogleCustomerReviewsEmail,
} from "@/lib/google-customer-reviews";
import {
  clearGoogleCustomerReviewsCookies,
  setGoogleCustomerReviewsCookie,
} from "@/lib/google-customer-reviews.server";

async function timed<T>(requestId: string, stage: string, work: () => Promise<T>): Promise<T> {
  const startedAt = Date.now();
  try {
    return await work();
  } finally {
    console.info("[checkout-timing]", { requestId, stage, durationMs: Date.now() - startedAt });
  }
}

type CheckoutRequestBody = {
  customer: {
    name: string;
    phone: string;
    email?: string;
  };
  address: CheckoutAddressInput;
  items: CartLine[];
  /** Optional customer-typed coupon code — re-validated and re-priced here, never trusted from an earlier /api/coupon/quote call. */
  couponCode?: string;
  attribution?: unknown;
  /** Last promotion this browser saw (sanitized server-side in src/lib/promotion.ts). */
  promotion?: unknown;
  /** Anonymous PostHog distinct id, only present when analytics was consented. */
  analyticsId?: string;
  turnstileToken?: string;
  /** Storefront locale the customer checked out in — persisted on the order so customer emails/notes can match it. */
  locale?: string;
  /**
   * Optional customer delivery note. Stored as the WooCommerce order's native
   * `customer_note` and later copied into the ViettelPost shipment's
   * ORDER_NOTE by the epic-viettelpost-shipping wp-admin plugin.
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

function requestedVatRate(body: CheckoutRequestBody): number | undefined {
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
  const requestId = randomUUID();
  const startedAt = Date.now();
  try {
    return await handleCheckout(request, requestId);
  } finally {
    console.info("[checkout-timing]", { requestId, stage: "total", durationMs: Date.now() - startedAt });
  }
}

async function handleCheckout(request: Request, requestId: string) {
  let body: CheckoutRequestBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  // Storefront locale for this order — drives the language of the customer's
  // confirmation emails (see the WordPress epic-order-emails plugin, which
  // reads the `_epic_locale` order meta). Falls back to the site default.
  const locale = isSupportedLocale(body?.locale) ? body.locale : DEFAULT_LOCALE;

  // Anonymous PostHog id — a random UUID the browser generated after consent,
  // never customer data. Used to join a future server-side purchase event to
  // the same person; dropped when the browser sent nothing or something odd.
  const analyticsId =
    typeof body?.analyticsId === "string" && /^[A-Za-z0-9-]{8,64}$/.test(body.analyticsId)
      ? body.analyticsId
      : null;

  // Optional customer delivery note — sanitized to one line and capped at 250
  // chars here, then stored as the order's native `customer_note` (staff see
  // it in wp-admin and the customer's emails). The ViettelPost booking plugin
  // copies it into the shipment's ORDER_NOTE.
  const customerNote = sanitizeShippingNote(body?.shippingNote);

  let invoice;
  try { invoice = parseInvoiceDetails(body?.invoiceRequested, body?.invoiceDetails); }
  catch { return NextResponse.json({ error: "Invalid invoice details" }, { status: 400 }); }

  // Block automated submissions first — Turnstile verification happens
  // before any field validation below. This is the endpoint that actually
  // creates a WooCommerce order, so it's the highest-value spam target on
  // the site.
  const gate = await timed(requestId, "turnstile", () => verifyTurnstileForRequest(body?.turnstileToken, request));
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


  // Normalize the customer's post-merger 2-tier address (province + ward) and
  // resolve it against ViettelPost's master data — every step below (fee
  // quote, order fields) works on the normalized result.
  const [addressResult, linesResult, sessionResult] = await Promise.allSettled([
    timed(requestId, "address", () => normalizeCheckoutAddress(body?.address)),
    timed(requestId, "catalog_variations", () => resolveCartLines(body.items)),
    timed(requestId, "session", () => readSessionCookie()),
  ]);

  if (addressResult.status === "rejected") {
    const err = addressResult.reason;
    if (err instanceof InvalidAddressError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    if (err instanceof UnresolvableAddressError) {
      return NextResponse.json({ error: err.message }, { status: 422 });
    }
    throw err;
  }
  const address = addressResult.value;

  if (linesResult.status === "rejected") {
    const err = linesResult.reason;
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
  const lines = linesResult.value;
  if (sessionResult.status === "rejected") throw sessionResult.reason;
  const session = sessionResult.value;
  const subtotal = cartSubtotal(lines);
  const weightGrams = cartWeightGrams(lines);

  // Never trust a client-computed fee or discount. The only non-coupon
  // free-shipping rule retained here is the >=10kg bulk-order rule.
  const standardFreeShipping = isBulkFreeShippingEligible(weightGrams);

  const [feeResult, couponQuoteResult] = await Promise.allSettled([
    timed(requestId, "shipping", () => calculateFee({
      receiverProvinceName: address.provinceName,
      receiverAddress: formatDeliveryAddress(address),
      insuranceValue: subtotal,
      // This route always creates a COD order, so the courier collects the
      // goods value. Quoting without it picks a service ViettelPost refuses
      // for COD and under-quotes the real booking.
      moneyCollection: subtotal,
      items: lines.map((l) => ({
        name: l.bean.name,
        quantity: l.quantity,
        weightGrams: l.unitWeightGrams,
      })),
    })),
    timed(requestId, "coupon", () => quoteCoupon({
      code: body.couponCode,
      email: customer.email,
      phone: customer.phone,
      items: lines.map((l) => ({
        product_id: l.bean.id,
        variation_id: l.variationId,
        quantity: l.quantity,
        unit_price: l.unitPrice,
      })),
    })),
  ]);

  let realShippingFee: number | undefined;
  let shippingBreakdown: { base: number; fuel: number; vat: number; total: number } | undefined;
  let shippingService: string | undefined;
  if (feeResult.status === "fulfilled") {
    realShippingFee = feeResult.value.total;
    shippingBreakdown = feeResult.value.breakdown;
    shippingService = feeResult.value.service;
  } else {
    const err = feeResult.reason;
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
      // Order already qualifies for free shipping either way (subtotal or
      // the >=10kg bulk-weight rule) — a ViettelPost quote failure here
      // (most likely this order's weight exceeding ViettelPost's standard
      // parcel-size limits, for a genuinely large wholesale order) doesn't
      // need to block it. realShippingFee stays undefined; the order note
      // below flags that staff need to arrange/cost the shipment manually.
    } else {
      throw err;
    }
  }

  // Coupon quoting is handled separately from the ViettelPost/threshold block above
  // so a coupon-infra failure never blocks a checkout that isn't even using
  // one — the overwhelming majority of orders. Only a customer-typed code
  // that we then can't verify fails the request; if no code was typed, an
  // unreachable/misconfigured quote endpoint just means "no discount",
  // logged for follow-up rather than surfaced to the customer.
  let couponResult: Awaited<ReturnType<typeof quoteCoupon>>;
  if (couponQuoteResult.status === "fulfilled") {
    couponResult = couponQuoteResult.value;
  } else {
    const err = couponQuoteResult.reason;
    if (body.couponCode && (err instanceof CouponQuoteConfigError || err instanceof CouponQuoteApiError)) {
      return NextResponse.json({ error: `Could not apply the coupon: ${err.message}` }, { status: 502 });
    }
    if (err instanceof CouponQuoteConfigError || err instanceof CouponQuoteApiError) {
      console.error("[checkout] coupon quote failed with no code typed — proceeding without a discount", err);
      couponResult = { valid: true, message: null, items: [], discountAmount: 0, freeShipping: false };
    } else {
      throw err;
    }
  }

  // A typed code that didn't apply to anything is a customer-facing error —
  // fail the order rather than silently dropping the discount they expected.
  // An empty couponCode (no code typed) always comes back `valid: true` with
  // an empty `items` array, so this only fires for a real bad code.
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

  const discountAmount = couponResult.discountAmount;
  const freeShipping = standardFreeShipping || couponResult.freeShipping;

  // Free shipping (by subtotal or bulk weight): the customer pays 0
  // shipping, but the real ViettelPost-quoted fee (what staff will actually
  // book/pay for the shipment), when ViettelPost could quote one, is still
  // recorded in the order note below so it isn't lost.
  const shippingFee = freeShipping ? 0 : (realShippingFee as number);

  const { vatRate, vatBase, vatAmount, total } = resolveRetailVat(subtotal, discountAmount, shippingFee);

  // The customer's checkout form carries the rate from the authoritative
  // shipping quote. If the 2027 cutoff passed while they were filling it in,
  // refuse to silently charge a different amount: 409 lets the client refresh
  // the quote and explicitly re-confirm while keeping their form intact.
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

  if (campaignCouponApplied && !isCoffeeMonthCampaignActive()) {
    return NextResponse.json(
      { error: "The FREESHIP offer ended while checkout was processing. Please refresh your cart." },
      { status: 409 },
    );
  }

  // Create the WooCommerce order — this is the order-of-record. ViettelPost
  // shipment booking is deliberately NOT done here: it used to fire
  // automatically right after order creation, but shipments (COD amount,
  // recipient, weight) now always get a staff review first — see the
  // "Create ViettelPost shipment(s)" bulk action and the per-order "Ship via
  // ViettelPost" button in the epic-viettelpost-shipping wp-admin plugin.
  // This route's whole job ends at placing the order.
  let order;
  let internalNote = "";
  try {
    internalNote =
      `ViettelPost — receiver province:${address.provinceName} (VTP id ${address.vtpProvinceId}), ward:${address.wardName}, address:${formatDeliveryAddress(address)}.` +
      ` COD total ${formatVnd(total)}.` +
      (customerNote ? ` Delivery note: ${customerNote}.` : "") +
      (freeShipping
        ? ` Free shipping applied (${couponResult.freeShipping
            ? `coupon(s) ${couponResult.items.filter((i) => i.freeShipping).map((i) => i.code).join(", ")}`
            : `bulk order — total weight ${formatWeightLabel(weightGrams)}`
          })` +
          (realShippingFee !== undefined
            ? ` — real ViettelPost quote was ${formatVnd(realShippingFee)}, waived for the customer.`
            : ` — ViettelPost could not quote this order (likely its weight exceeds ViettelPost's standard parcel limits); arrange and cost shipping manually.`)
        : "") +
      (couponResult.items.length > 0
        ? ` Coupon(s) applied: ${couponResult.items.map((i) => i.code).join(", ")}${discountAmount > 0 ? ` — ${formatVnd(discountAmount)} off.` : "."}`
        : "");

    order = await timed(requestId, "create_order", () => createOrder({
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
      shippingFee,
      // Signed-in customer → attach the WooCommerce customer the account's
      // plugin upsert created at sign-in, so the order is natively theirs on
      // top of the email-based order link.
      customerId: session?.wcCustomerId ?? undefined,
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
      couponLines: couponLinesFromQuote(couponResult),
      feeLines: [...feeLinesFromQuote(couponResult), { name: vatFeeName(vatRate), total: String(vatAmount), tax_status: "none" }],
      // Customer's optional delivery note → WooCommerce's native customer_note.
      customerNote: customerNote || undefined,
      // Persist the storefront locale so the customer's order emails render in
      // the language they shopped in.
      deferInternalNote: true,
      metaData: [
        ...invoiceMetadata(invoice),
        { key: "_epic_vat_base", value: String(vatBase) },
        { key: "_epic_vat_rate", value: String(vatRate) },
        { key: "_epic_vat_amount", value: String(vatAmount) },
        { key: "_epic_locale", value: locale },
        { key: "_epic_checkout_internal_note", value: internalNote },
        ...(shippingBreakdown
          ? [
              { key: "_epic_shipping_quote_breakdown", value: JSON.stringify(shippingBreakdown) },
              { key: "_epic_shipping_quote_service", value: shippingService ?? "" },
            ]
          : []),
        ...campaignAttributionMetaData(body.attribution),
        ...promotionMetaData(body.promotion),
        ...(analyticsId ? [{ key: "_epic_analytics_id", value: analyticsId }] : []),
      ],
      internalNote,
    }));
  } catch (err) {
    if (err instanceof WooCommerceConfigError) {
      return NextResponse.json({ error: err.message }, { status: 500 });
    }
    if (err instanceof WooCommerceApiError) {
      return NextResponse.json(
        { error: `Could not create the order: ${err.message}` },
        { status: 502 },
      );
    }
    throw err;
  }

  after(async () => {
    try {
      await timed(requestId, "order_note", () => addOrderNote(order.id, internalNote));
    } catch (err) {
      console.error("[checkout] deferred order note failed", {
        requestId,
        orderId: order.id,
        error: err instanceof Error ? err.name : "unknown",
      });
    }
  });

  const confirmedAt = new Date().toISOString();
  const response = NextResponse.json({
    orderNumber: order.number,
    // No ViettelPost shipment exists yet at this point, by design — see the
    // comment above. trackingCode/eta stay null until staff book it from wp-admin;
    // the success page already renders the tracking row conditionally, so
    // it just quietly doesn't show one yet.
    trackingCode: null,
    eta: null,
    subtotal,
    shippingFee,
    discountAmount,
    vatBase, vatAmount, vatRate,
    couponCodes: couponResult.items.map((i) => i.code),
    total,
  });

  if (isGoogleCustomerReviewsEmail(customer.email)) {
    await setGoogleCustomerReviewsCookie(response, {
      orderNumber: order.number,
      email: customer.email.trim(),
      estimatedDeliveryDate: estimateGoogleCustomerReviewsDeliveryDate(new Date(confirmedAt)),
      confirmedAt,
    });
  } else {
    clearGoogleCustomerReviewsCookies(response);
  }
  return response;
}
