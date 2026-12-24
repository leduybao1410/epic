"use client";

import { parseInvoiceDetails } from "@/lib/retail-vat";
import { hasCoffeePreparationOptions } from "@/lib/product-preparation";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ReliableImage } from "@/components/ReliableImage";
import { useCart } from "@/components/CartContext";
import { useAuth } from "@/context/AuthContext";
import { useI18n } from "@/i18n/use-locale";
import { useLocalizedPath } from "@/hooks/useLocalizedPath";
import { useCoffeeMonthRefresh } from "@/hooks/useCoffeeMonthRefresh";
import { formatVnd, parseVndPrice } from "@/lib/currency";
import { isValidVnPhone } from "@/lib/phone";
import { SHIPPING_NOTE_MAX_LENGTH } from "@/lib/shippingNote";
import { GRIND_OPTIONS, ROASTING_OPTIONS, wholesaleTierUnitPrice } from "@/lib/data";
import { Turnstile } from "@/components/Turnstile";
import { Checkbox } from "@/components/Checkbox";
import { ANALYTICS_CONSENT_EVENT, trackAddPaymentInfo, trackAddShippingInfo, trackBeginCheckout, trackCheckoutError, getAnalyticsDistinctId } from "@/lib/analytics";
import { localizedProductCopy } from "@/lib/product-copy";
import { readCampaignAttribution } from "@/lib/attribution";
import { readPromotionExposure } from "@/lib/promotion";
import { CoffeeMonthBanner } from "@/components/CoffeeMonthBanner";
import {
  buildReceiptItems,
  saveOrderReceipt,
  saveOrderSnapshot,
} from "@/lib/orderReceipt";
import { CheckoutDraftGuard } from "@/components/CheckoutDraftGuard";
import {
  clearCheckoutDraft,
  hasCheckoutDraftData,
  loadCheckoutDraft,
  saveCheckoutDraft,
} from "@/lib/checkoutDraft";

type FeeState =
  | { status: "idle" }
  | { status: "loading" }
  | {
      status: "ready";
      subtotal: number;
      shippingFee: number;
      discountAmount: number;
      vatRate: number;
      vatBase: number;
      vatAmount: number;
      total: number;
    }
  | { status: "error"; message: string };

/**
 * Line-item pack weight for the order summary, e.g. "250g" or "1kg" — grams
 * below 1000 render as-is, 1000+ switches to kg (trimmed of a trailing
 * ".0"). Computed from `bean.weightGrams × quantity`, the same figure
 * ViettelPost shipping fees are already based on (see `cartWeightGrams` in
 * src/lib/cart.ts), so it always matches what's actually being shipped
 * even when quantity doesn't line up with a PACK_OPTIONS value.
 */
function formatWeight(grams: number): string {
  if (!Number.isFinite(grams) || grams <= 0) return "";
  if (grams < 1000) return `${grams}g`;
  const kg = grams / 1000;
  return `${kg % 1 === 0 ? kg : kg.toFixed(2).replace(/0+$/, "").replace(/\.$/, "")}kg`;
}

export default function CheckoutPage() {
  const {
    items,
    appliedCouponCode,
    coupon,
    applyCoupon,
    removeCoupon,
    setCouponContact,
  } = useCart();
  const { t, locale, translations } = useI18n();
  const localizedPath = useLocalizedPath();
  const router = useRouter();
  const { session, loading: sessionLoading } = useAuth();
  const campaignRevision = useCoffeeMonthRefresh();

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  // Show the phone-format error only after the field has been left once, so a
  // half-typed number doesn't flash an error on every keystroke.
  const [phoneBlurred, setPhoneBlurred] = useState(false);
  const [email, setEmail] = useState("");
  const [streetAddress, setStreetAddress] = useState("");
  // Optional delivery note. Carried to the WooCommerce order's native
  // `customer_note` and later copied into the ViettelPost shipment's
  // ORDER_NOTE by the epic-viettelpost-shipping wp-admin plugin. Capped at
  // 250 chars (SHIPPING_NOTE_MAX_LENGTH) on both sides of the boundary.
  const [shippingNote, setShippingNote] = useState("");
  const [invoiceRequested, setInvoiceRequested] = useState(false);
  const [invoiceDetails, setInvoiceDetails] = useState({ company: "", taxId: "", address: "", email: "" });

  // Whether the customer has edited the form this visit — the draft prompt
  // only fires for data the customer actually entered (not for values
  // prefilled from their account or a restored draft).
  const [touched, setTouched] = useState(false);
  // Set once a saved draft has been re-filled, so we can offer to clear it.
  const [draftRestored, setDraftRestored] = useState(false);

  // Signed-in customer → prefill the contact fields from their Google
  // profile. Only fills empty fields (name + email; Google's identity has no
  // phone number) so something the customer already typed is never
  // overwritten — the fields stay editable in case they want a different
  // delivery name/address.
  useEffect(() => {
    if (sessionLoading || !session) return;
    // Prefill once on sign-in state change only — not on every keystroke.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!name.trim() && session.name) setName(session.name);
    if (!email.trim() && session.email) setEmail(session.email);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionLoading, session]);

  // The post-2025-merger 2-tier structure (province + ward, no district) —
  // the only address layout the storefront collects. The server resolves the
  // province against ViettelPost's master data before quoting/booking.
  const [newProvinceId, setNewProvinceId] = useState("");
  const [newProvinceName, setNewProvinceName] = useState("");
  const [newWardId, setNewWardId] = useState("");
  const [newWardName, setNewWardName] = useState("");

  // Restore a previously saved checkout draft (see CheckoutDraftGuard) into
  // still-empty fields only, so a fresh/partial form is never overwritten by
  // stale data. Runs once on mount.
  useEffect(() => {
    const draft = loadCheckoutDraft();
    if (!draft) return;
    /* eslint-disable react-hooks/set-state-in-effect */
    if (!name.trim() && draft.name) setName(draft.name);
    if (!phone.trim() && draft.phone) setPhone(draft.phone);
    if (!email.trim() && draft.email) setEmail(draft.email);
    if (!streetAddress.trim() && draft.streetAddress) setStreetAddress(draft.streetAddress);
    if (!newProvinceId && draft.newProvinceId) {
      setNewProvinceId(draft.newProvinceId);
      setNewProvinceName(draft.newProvinceName);
    }
    if (!newWardId && draft.newWardId) {
      setNewWardId(draft.newWardId);
      setNewWardName(draft.newWardName);
    }
    if (!shippingNote.trim() && draft.shippingNote) setShippingNote(draft.shippingNote);
    setDraftRestored(true);
    /* eslint-enable react-hooks/set-state-in-effect */
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [fee, setFee] = useState<FeeState>({ status: "idle" });

  // Debounce the street text so the fee quote only fires ~2s after the
  // customer stops typing — otherwise every keystroke would trigger a
  // ViettelPost round-trip through /api/shipping/fee. The province/ward
  // pickers only change on a deliberate selection, so they don't need this.
  const [debouncedStreet, setDebouncedStreet] = useState(streetAddress);
  useEffect(() => {
    const id = setTimeout(() => setDebouncedStreet(streetAddress), 2000);
    return () => clearTimeout(id);
  }, [streetAddress]);

  // Coupon code/quote itself lives in CartContext (shared with the cart
  // sidebar's own code input — applying or removing it in either place
  // updates both). `couponInput` here is just this page's own draft text
  // for the field, only committed via applyCoupon() on click.
  const [couponInput, setCouponInput] = useState("");

  const [paymentMethod, setPaymentMethod] = useState<"cod" | "sepay">("cod");
  const [submitting, setSubmitting] = useState(false);
  const submitLockRef = useRef(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  // Set when the server rejects a stale VAT quote with 409. The shipping quote
  // is refreshed and the customer must explicitly confirm the new rate/total
  // before submitting again; none of the form fields are cleared.
  const [vatChange, setVatChange] = useState<{ rate: number } | null>(null);
  const [turnstileError, setTurnstileError] = useState(false);
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const errorSummaryRef = useRef<HTMLDivElement>(null);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [captchaKey, setCaptchaKey] = useState(0);
  const [feeRetryKey, setFeeRetryKey] = useState(0);
  const beganCheckoutRef = useRef(false);
  const shippingInfoSentRef = useRef(false);
  // Flipped true once the order is submitted, so CheckoutDraftGuard stops
  // guarding programmatic navigation to the success / SePay pages.
  const leaveAllowedRef = useRef(false);

  // GA4 funnel — fire begin_checkout once when the page mounts with a
  // non-empty bag.
  useEffect(() => {
    const maybeTrack = () => {
      if (items.length > 0 && !beganCheckoutRef.current && trackBeginCheckout(items)) {
        beganCheckoutRef.current = true;
      }
    };
    const onConsentChange = (event: Event) => {
      if ((event as CustomEvent<"granted" | "denied">).detail === "granted") maybeTrack();
    };
    maybeTrack();
    window.addEventListener(ANALYTICS_CONSENT_EVENT, onConsentChange);
    return () => window.removeEventListener(ANALYTICS_CONSENT_EVENT, onConsentChange);
  }, [items]);

  // GA4's event value is merchandise only; shipping is reported separately.
  useEffect(() => {
    const maybeTrack = () => {
      if (fee.status !== "ready" || shippingInfoSentRef.current) return;
      if (appliedCouponCode && coupon.status === "loading") return;
      if (trackAddShippingInfo(
        items,
        fee.shippingFee === 0 ? "Free shipping" : "Standard",
        coupon.status === "ready" ? coupon.discountAmount : 0,
        coupon.status === "ready" ? coupon.items.map((item) => item.code).join(",") : undefined,
      )) shippingInfoSentRef.current = true;
    };
    const onConsentChange = (event: Event) => {
      if ((event as CustomEvent<"granted" | "denied">).detail === "granted") maybeTrack();
    };
    maybeTrack();
    window.addEventListener(ANALYTICS_CONSENT_EVENT, onConsentChange);
    return () => window.removeEventListener(ANALYTICS_CONSENT_EVENT, onConsentChange);
  }, [appliedCouponCode, coupon, fee, items]);

  const cartLines = useMemo(
    () =>
      items.map((i) => ({
        slug: i.bean.slug,
        quantity: i.quantity,
        grind: i.grind,
        roasting: i.roasting,
        variationId: i.variation?.variationId,
      })),
    [items],
  );
  const cartKey = useMemo(() => JSON.stringify(cartLines), [cartLines]);

  // The chosen payment method is recorded when the customer submits checkout,
  // including the default COD selection.
  function selectPayment(method: "cod" | "sepay") {
    setPaymentMethod(method);
  }

  function handleNewProvinceChange(id: string, name: string) {
    setTouched(true);
    setNewProvinceId(id);
    setNewProvinceName(name);
    setNewWardId("");
    setNewWardName("");
    setFee({ status: "idle" });
  }

  function handleNewWardChange(id: string, name: string) {
    setTouched(true);
    setNewWardId(id);
    setNewWardName(name);
    setFee({ status: "idle" });
  }

  // Live shipping fee — only runs once a full address + non-empty cart are
  // in place; resetting to "idle" when the address is incomplete happens in
  // the onChange handlers above (user interaction), not here. The server
  // resolves the province against ViettelPost's master data and quotes via
  // its address-detail (NLP) fee API.
  useEffect(() => {
    if (cartLines.length === 0) return;
    if (!newProvinceId || !newWardId || !debouncedStreet.trim()) return;

    let cancelled = false;
    // Standard fetch-in-effect loading indicator: this is the "notify React
    // a request has started" half of synchronizing with an external system
    // (the ViettelPost fee API); the result is applied asynchronously below.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setFee({ status: "loading" });

    const payload = {
      newProvinceCode: newProvinceId,
      newProvinceName,
      newWardCode: newWardId,
      newWardName,
      streetAddress: debouncedStreet,
      items: cartLines,
      // COD is collected by the courier, and ViettelPost refuses some cheap
      // services for collect-on-delivery parcels — the same ones the booking
      // plugin can't pick. Quote the method the customer chose so the preview
      // matches the final charge.
      paymentMethod,
      // A free-shipping coupon waives the fee server-side; the preview only
      // matches the order when it knows which code is applied.
      couponCode: appliedCouponCode || undefined,
      // Contact details allow the server to apply the same auto-apply coupon
      // rules when building the authoritative VAT-inclusive total.
      email: email.trim() || undefined,
      phone: phone.trim() || undefined,
    };

    fetch("/api/shipping/fee", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
      .then(async (r) => {
        const data = await r.json();
        if (cancelled) return;
        if (!r.ok) {
          setFee({ status: "error", message: data?.error ?? t("checkout.errorAddress") });
          return;
        }
        const discountAmount = data.discountAmount ?? 0;
        const vatBase = data.vatBase ?? Math.max(0, data.subtotal - discountAmount);
        const vatRate = Number(data.vatRate ?? 8);
        setFee({
          status: "ready",
          subtotal: data.subtotal,
          shippingFee: data.shippingFee,
          discountAmount,
          vatRate,
          vatBase,
          vatAmount: data.vatAmount ?? Math.round((vatBase * vatRate) / 100),
          total: data.total,
        });
      })
      .catch(() => {
        if (!cancelled) setFee({ status: "error", message: t("checkout.errorAddress") });
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newProvinceId, newProvinceName, newWardId, newWardName, debouncedStreet, cartKey, campaignRevision, appliedCouponCode, feeRetryKey, paymentMethod, coupon.status, coupon.status === "ready" ? coupon.discountAmount : 0, coupon.status === "ready" ? coupon.items.map((i) => i.code).sort().join(",") : ""]);

  // Coupon quoting itself (fetch, debounce, auto-apply/typed-code state)
  // lives in CartContext, shared with the cart sidebar. This page only
  // feeds its contact fields into it — restriction checks (first-order-
  // only, allowlist) need email/phone, which only this page collects.
  // CartContext's own effect re-quotes (debounced) whenever this changes.
  useEffect(() => {
    setCouponContact({ email: email || undefined, phone: phone || undefined });
  }, [email, phone, setCouponContact]);

  // Whether the customer's typed-and-applied code actually landed as a
  // discount. Matched by code rather than by the `autoApplied` flag — a
  // typed code that also happens to already qualify as an auto-apply
  // coupon still shows as applied, not as an error.
  const typedCodeApplied =
    !appliedCouponCode ||
    (coupon.status === "ready" &&
      coupon.items.some((i) => i.code.toUpperCase() === appliedCouponCode.toUpperCase()));
  const autoAppliedCoupons =
    coupon.status === "ready" ? coupon.items.filter((i) => i.autoApplied) : [];
  const freeShippingCoupon =
    coupon.status === "ready" ? coupon.items.find((i) => i.freeShipping) : undefined;

  const addressComplete = !!newProvinceId && !!newWardId;
  const phoneValid = isValidVnPhone(phone);
  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  let invoiceValid = true;
  try { parseInvoiceDetails(invoiceRequested, invoiceDetails); } catch { invoiceValid = false; }
  const invalidCheckoutFields = [
    !invoiceValid ? { id: "invoice-company", label: t("retailVat.invoiceRequest") } : null,
    !name.trim() ? { id: "checkout-name", label: t("checkout.name") } : null,
    !phoneValid ? { id: "checkout-phone", label: t("checkout.phone") } : null,
    !emailValid ? { id: "checkout-email", label: t("checkout.email") } : null,
    !streetAddress.trim() ? { id: "checkout-street", label: t("checkout.street") } : null,
    !newProvinceId ? { id: "checkout-province", label: t("checkout.newProvince") } : null,
    !newWardId ? { id: "checkout-ward", label: t("checkout.newWard") } : null,
    fee.status !== "ready" ? { id: "checkout-shipping", label: t("checkout.shippingFee") } : null,
    !turnstileToken ? { id: "checkout-verification", label: t("checkout.verification", "Order verification") } : null,
  ].filter((field): field is { id: string; label: string } => field !== null);

  function focusErrorSummary() {
    requestAnimationFrame(() => errorSummaryRef.current?.focus());
  }

  // Snapshot of the details CheckoutDraftGuard may save, and whether the
  // customer has entered enough for it to be worth prompting about.
  const draftData = {
    name,
    phone,
    email,
    streetAddress,
    newProvinceId,
    newProvinceName,
    newWardId,
    newWardName,
    shippingNote,
    savedAt: 0,
  };
  const draftDirty = touched && hasCheckoutDraftData(draftData);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitLockRef.current || submitting) return;
    setSubmitAttempted(true);
    const invalidFields = invalidCheckoutFields;
    if (items.length === 0 || invalidFields.length > 0) {
      const first = invalidFields[0];
      const code = first?.id === "checkout-phone" ? "invalid_phone" : first?.id === "checkout-shipping" ? "shipping_quote" : first?.id === "checkout-verification" ? "turnstile" : "missing_fields";
      const field = first?.id === "checkout-phone" ? "phone" : first?.id === "checkout-street" || first?.id === "checkout-province" || first?.id === "checkout-ward" ? "address" : first?.id === "checkout-shipping" ? "shipping" : first?.id === "checkout-verification" ? "verification" : "form";
      trackCheckoutError(code, field, locale);
      focusErrorSummary();
      return;
    }
    if (fee.status !== "ready") {
      trackCheckoutError("shipping_quote", "shipping", locale);
      focusErrorSummary();
      return;
    }
    if (vatChange) {
      document.getElementById("checkout-vat-change")?.focus();
      return;
    }
    if (!turnstileToken) {
      trackCheckoutError("turnstile", "verification", locale);
      focusErrorSummary();
      return;
    }
    submitLockRef.current = true;
    trackAddPaymentInfo(
      items,
      paymentMethod,
      coupon.status === "ready" ? coupon.discountAmount : 0,
      coupon.status === "ready" ? coupon.items.map((item) => item.code).join(",") : undefined,
    );
    setSubmitting(true);
    setSubmitError(null);

    const endpoint = paymentMethod === "sepay" ? "/api/sepay/checkout" : "/api/checkout";

    try {
      if (paymentMethod === "cod") {
        sessionStorage.setItem("epic.checkout.codStartedAt", String(Date.now()));
      }
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customer: { name, phone, email: email || undefined },
          address: {
            streetAddress,
            newProvinceCode: newProvinceId,
            newProvinceName,
            newWardCode: newWardId,
            newWardName,
          },
          items: cartLines,
          couponCode: appliedCouponCode || undefined,
          attribution: readCampaignAttribution(),
          promotion: readPromotionExposure(),
          analyticsId: getAnalyticsDistinctId() ?? undefined,
          turnstileToken,
          locale,
          shippingNote: shippingNote.trim() || undefined,
          invoiceRequested, invoiceDetails: invoiceRequested ? invoiceDetails : undefined,
          // Authoritative rate from the shipping quote; the route re-resolves
          // the rate and answers 409 if the cutoff passed meanwhile.
          vatRate: fee.vatRate,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        // Tokens are single-use — remount the widget so the visitor gets a
        // fresh challenge on their next attempt.
        setCaptchaKey((k) => k + 1);
        clearCheckoutTiming();
        if (res.status === 409 && data?.code === "VAT_RATE_CHANGED") {
          // Keep every form field intact, refresh the authoritative shipping
          // quote, and require an explicit confirmation of the new total.
          setVatChange({ rate: Number(data.vatRate) || 10 });
          setFeeRetryKey((k) => k + 1);
          setSubmitError(null);
          trackCheckoutError("server_rejected", "payment", locale);
          submitLockRef.current = false;
          setSubmitting(false);
          return;
        }
        setSubmitError(data?.error ?? t("checkout.errorGeneric"));
        trackCheckoutError("server_rejected", "payment", locale);
        submitLockRef.current = false;
        setSubmitting(false);
        return;
      }

      // Details were accepted (order placed, or the SePay payment is starting)
      // — the guard must let this programmatic navigation through. COD has
      // placed the order now so its draft is cleared; SePay keeps the draft
      // (and the cart) until payment is confirmed so a customer returned to
      // normal checkout by an expired VAT quote can review fresh totals
      // without re-entering their details.
      leaveAllowedRef.current = true;
      if (paymentMethod === "sepay") {
        saveCheckoutDraft({ ...draftData, savedAt: Date.now() });
      } else {
        clearCheckoutDraft();
      }

      if (paymentMethod === "sepay") {
        // Nothing has been placed yet — the cart isn't cleared and no order
        // exists until the SePay IPN webhook confirms payment. Stash the
        // signed gateway form for the waiting page to submit (the page
        // POSTs it to SePay's hosted checkout and redirects); it's
        // re-fetchable by returning here and restarting checkout if the tab
        // is closed/lost.
        sessionStorage.setItem(
          `sepay:${data.orderId}`,
          JSON.stringify({
            form: { action: data.form.action, fields: data.form.fields },
            subtotal: data.subtotal,
            shippingFee: data.shippingFee,
            discountAmount: data.discountAmount,
            vatRate: data.vatRate,
            vatBase: data.vatBase,
            vatAmount: data.vatAmount,
            couponCodes: data.couponCodes,
            total: data.total,
            expiresInSeconds: data.expiresInSeconds,
            createdAt: Date.now(),
          }),
        );
        // The order number doesn't exist yet, so stash the customer/address/
        // items keyed by orderId — the waiting page merges this into the
        // receipt once the webhook confirms payment and the order is real.
        saveOrderSnapshot(data.orderId, {
          customer: { name, phone, email: email || undefined },
          address: {
            street: streetAddress,
            ward: newWardName,
            district: "",
            province: newProvinceName,
          },
          items: buildReceiptItems(items),
          shippingNote: shippingNote.trim() || undefined,
        });
        router.push(`${localizedPath("/checkout/sepay")}?orderId=${encodeURIComponent(data.orderId)}`);
        return;
      }

      // COD — the order is already placed, so stash the full receipt keyed by
      // order number right now (the success page reads it to render a rich
      // confirmation; totals come from the server response, not the client).
      saveOrderReceipt({
        orderNumber: data.orderNumber ?? "",
        trackingCode: data.trackingCode ?? null,
        eta: data.eta ?? null,
        subtotal: data.subtotal,
        shippingFee: data.shippingFee,
        discountAmount: data.discountAmount ?? 0,
        vatRate: data.vatRate,
        vatBase: data.vatBase,
        vatAmount: data.vatAmount,
        total: data.total ?? 0,
        couponCodes: data.couponCodes ?? [],
        paymentMethod: "cod",
        customer: { name, phone, email: email || undefined },
        address: {
          street: streetAddress,
          ward: newWardName,
          district: "",
          province: newProvinceName,
        },
        items: buildReceiptItems(items),
        shippingNote: shippingNote.trim() || undefined,
        warning: data.warning ? true : undefined,
      });

      const params = new URLSearchParams({
        order: data.orderNumber ?? "",
        tracking: data.trackingCode ?? "",
        eta: data.eta ?? "",
        total: String(data.total ?? 0),
      });
      params.set("measure", "cod");
      if (data.warning) params.set("warning", "1");
      router.push(`${localizedPath("/checkout/success")}?${params.toString()}`);
    } catch {
      clearCheckoutTiming();
      setSubmitError(t("checkout.errorGeneric"));
      trackCheckoutError("submit_failed", "form", locale);
      submitLockRef.current = false;
      setSubmitting(false);
    }
  }

  if (items.length === 0) {
    return (
      <div className="px-5 md:px-14 pt-[76px] pb-24">
        <h1 className="mb-6 font-display text-[52px] leading-[1.02] font-normal">
          {t("checkout.title")}
        </h1>
        <p className="text-[15px] text-body-muted">{t("checkout.emptyCart")}</p>
        <Link
          href={localizedPath("/coffee")}
          className="mt-4 inline-block text-[13px] tracking-[0.08em] text-orange uppercase hover:text-ink"
        >
          {t("cart.browse")}
        </Link>
      </div>
    );
  }

  return (
    <div className="px-5 md:px-14 pt-[76px] pb-24">
      <h1 className="mb-10 font-display text-[52px] leading-[1.02] font-normal">
        {t("checkout.title")}
      </h1>
      {locale === "vi" && <CoffeeMonthBanner slot="checkout_banner" />}

      {draftRestored && (
        <div className="mb-6 flex max-w-[960px] flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-alt px-4 py-3 text-[13px] text-body-muted">
          <span>{t("checkout.draft.restored")}</span>
          <button
            type="button"
            onClick={() => {
              clearCheckoutDraft();
              setDraftRestored(false);
            }}
            className="cursor-pointer text-[12px] tracking-[0.06em] text-orange-dark uppercase underline underline-offset-4 hover:text-ink"
          >
            {t("checkout.draft.clear")}
          </button>
        </div>
      )}

      <form noValidate onSubmit={handleSubmit} className="grid max-w-[1440px] grid-cols-1 gap-8 md:grid-cols-2 md:gap-12 lg:grid-cols-3">
        {submitAttempted && invalidCheckoutFields.length > 0 && (
          <div ref={errorSummaryRef} tabIndex={-1} role="alert" aria-live="assertive" className="order-0 rounded-xl border border-orange/50 bg-alt p-4 text-[14px] text-ink md:col-span-2 lg:col-span-full">
            <p className="font-medium">{t("checkout.fixFields", "Check these details before placing your order:")}</p>
            <ul className="mt-2 list-disc pl-5">
              {invalidCheckoutFields.map((field) => <li key={field.id}><a className="underline underline-offset-2" href={`#${field.id}`}>{field.label}</a></li>)}
            </ul>
          </div>
        )}
        <div className="order-1 space-y-8 md:order-1">
          <fieldset className="space-y-4">
            <legend className="mb-1 font-mono text-[12px] tracking-[0.1em] text-orange-dark uppercase">
              {t("checkout.contact")}
            </legend>
            {session && (
              <p className="text-[12px] text-body-muted">
                {t("checkout.signedInAs")} {session.email}
              </p>
            )}
            <Field label={t("checkout.name")} required>
              <input
                id="checkout-name"
                autoComplete="name"
                value={name}
                onChange={(e) => {
                  setTouched(true);
                  setName(e.target.value);
                }}
                aria-invalid={submitAttempted && !name.trim()}
                className="w-full rounded-lg border border-border-strong bg-transparent px-3 py-[10px] text-[16px]"
              />
              {submitAttempted && !name.trim() && <p className="mt-1 text-[12px] text-orange-dark">{t("checkout.fieldRequired", "Please enter this information.")}</p>}
            </Field>
            <Field label={t("checkout.phone")} required>
              <input
                id="checkout-phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                value={phone}
                onChange={(e) => {
                  setTouched(true);
                  setPhone(e.target.value);
                }}
                onBlur={() => setPhoneBlurred(true)}
                aria-invalid={(phoneBlurred || submitAttempted) && !phoneValid}
                aria-describedby={(phoneBlurred || submitAttempted) && !phoneValid ? "checkout-phone-error" : undefined}
                className="w-full rounded-lg border border-border-strong bg-transparent px-3 py-[10px] text-[16px]"
              />
              {(phoneBlurred || submitAttempted) && !phoneValid && (
                <p id="checkout-phone-error" role="alert" className="mt-1.5 text-[12px] text-orange-dark">{phone.trim() ? t("checkout.phoneInvalid") : t("checkout.fieldRequired", "Please enter this information.")}</p>
              )}
            </Field>
            <Field label={t("checkout.email")} required>
              <input
                id="checkout-email"
                aria-describedby="checkout-email-note"
                required
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setTouched(true);
                  setEmail(e.target.value);
                }}
                aria-invalid={submitAttempted && !emailValid}
                className="w-full rounded-lg border border-border-strong bg-transparent px-3 py-[10px] text-[16px]"
              />
              <p id="checkout-email-note" className="mt-1.5 text-[12px] leading-relaxed text-body-muted">{t("retailVat.invoiceEmailNote")}</p>
              {submitAttempted && !emailValid && <p className="mt-1 text-[12px] text-orange-dark">{t("retailVat.requiredEmailError", "Enter a valid email address.")}</p>}
            </Field>
          </fieldset>

          <fieldset className="space-y-4">
            <legend className="mb-1 font-mono text-[12px] tracking-[0.1em] text-orange-dark uppercase">
              {t("checkout.address")}
            </legend>

            <p className="rounded-lg border border-border bg-alt px-3 py-[10px] text-[12px] leading-[1.5] text-body-muted">
              {t("checkout.vietnamNotice")}
            </p>

            <Field label={t("checkout.newProvince")} required>
                <NewProvinceSelect
                  id="checkout-province"
                value={newProvinceId}
                onChange={handleNewProvinceChange}
                placeholder={t("checkout.selectNewProvince")}
              />
              {submitAttempted && !newProvinceId && <p id="checkout-province-error" role="alert" className="mt-1 text-[12px] text-orange-dark">{t("checkout.fieldRequired", "Please choose a province or city.")}</p>}
            </Field>

            <Field label={t("checkout.newWard")} required>
              {newProvinceId === "" ? (
                <DisabledSelect id="checkout-ward" placeholder={t("checkout.selectNewProvinceFirst")} />
              ) : (
                <NewWardSelect
                  id="checkout-ward"
                  key={newProvinceId}
                  provinceId={newProvinceId}
                  value={newWardId}
                  onChange={handleNewWardChange}
                  placeholder={t("checkout.searchNewWard")}
                />
              )}
              {submitAttempted && !newWardId && <p id="checkout-ward-error" role="alert" className="mt-1 text-[12px] text-orange-dark">{t("checkout.fieldRequired", "Please choose a ward or commune.")}</p>}
            </Field>

            <Field label={t("checkout.street")} required>
              <input
                id="checkout-street"
                autoComplete="street-address"
                value={streetAddress}
                onChange={(e) => {
                  setTouched(true);
                  setStreetAddress(e.target.value);
                }}
                placeholder={t("checkout.streetPlaceholder")}
                aria-invalid={submitAttempted && !streetAddress.trim()}
                className="w-full rounded-lg border border-border-strong bg-transparent px-3 py-[10px] text-[16px]"
              />
              {submitAttempted && !streetAddress.trim() && <p className="mt-1 text-[12px] text-orange-dark">{t("checkout.fieldRequired", "Please enter this information.")}</p>}
            </Field>

            <Field label={t("checkout.shippingNote")}>
              <textarea
                value={shippingNote}
                onChange={(e) => {
                  setTouched(true);
                  setShippingNote(e.target.value);
                }}
                placeholder={t("checkout.shippingNotePlaceholder")}
                maxLength={SHIPPING_NOTE_MAX_LENGTH}
                rows={2}
                className="w-full resize-y rounded-lg border border-border-strong bg-transparent px-3 py-[10px] text-[16px]"
              />
            </Field>

          </fieldset>
        </div>

          <section aria-labelledby="invoice-heading" className="order-2 space-y-4 rounded-2xl border border-border p-6 md:col-span-2 md:order-3 lg:col-span-1 lg:order-2 lg:self-start">
            <h2 id="invoice-heading" className="font-mono text-[12px] tracking-[0.1em] text-orange-dark uppercase">{t("retailVat.invoiceTitle", "VAT invoice details")}</h2>
            <Checkbox checked={invoiceRequested} onChange={(e) => setInvoiceRequested(e.target.checked)} aria-controls="invoice-details" aria-expanded={invoiceRequested}>
              {t("retailVat.invoiceRequest")}
            </Checkbox>
            {invoiceRequested && <div id="invoice-details" className="space-y-4">
            {([
              ["company", "retailVat.company", t("retailVat.companyPlaceholder")],
              ["taxId", "retailVat.taxId", "0123456789"],
              ["address", "retailVat.invoiceAddress", t("retailVat.invoiceAddressPlaceholder")],
              ["email", "retailVat.invoiceEmail", "ketoan@example.com"],
            ] as const).map(([key, label, placeholder]) => <label key={key} className="block text-[13px]">{t(label)} <span aria-hidden="true">*</span>
              <input id={`invoice-${key}`} type={key === "email" ? "email" : "text"} required value={invoiceDetails[key]} placeholder={placeholder} aria-describedby={key === "email" ? "invoice-email-note" : undefined} onChange={(e) => setInvoiceDetails({ ...invoiceDetails, [key]: e.target.value })} aria-invalid={submitAttempted && !invoiceValid} className="mt-1 w-full rounded-lg border border-border-strong bg-transparent px-3 py-[10px] text-[16px]" />
              {key === "email" && <span id="invoice-email-note" className="mt-1.5 block text-[12px] leading-relaxed text-body-muted">{t("retailVat.invoiceEmailNote")}</span>}
            </label>)}
            {submitAttempted && !invoiceValid && <p className="text-orange-dark">{t("checkout.fieldRequired", "Please enter valid information.")}</p>}
            </div>}
          </section>

        <div className="order-3 md:order-2 lg:order-3">
          <div className="rounded-2xl border border-border p-6">
            <h2 className="mb-4 font-mono text-[12px] tracking-[0.1em] text-orange-dark uppercase">
              {t("checkout.orderSummary")}
            </h2>

            <details className="mb-4 rounded-lg border border-border px-3 py-2 md:hidden">
              <summary className="min-h-11 cursor-pointer content-center text-[13px] text-ink">
                {items.length} · {t("checkout.orderItems", "Order items")}
              </summary>
              <ul className="divide-y divide-border text-[13px]">
                {items.map((item) => (
                  <li key={`${item.bean.slug}-${item.variation?.variationId ?? "base"}`} className="py-2">
                    <span>{localizedProductCopy(item.bean, translations, t, locale).name}</span>
                    <span className="ml-2 text-body-muted">× {item.quantity} · {item.variation?.weightLabel ?? formatWeight(item.bean.weightGrams)}</span>
                  </li>
                ))}
              </ul>
            </details>

            <ul className="mb-4 -mt-1 hidden divide-y divide-border md:block">
              {items.map((i) => {
                const grindOpt = GRIND_OPTIONS.find((g) => g.value === i.grind);
                const grindLabel = hasCoffeePreparationOptions(i.bean) && grindOpt ? t(grindOpt.labelKey, grindOpt.fallback) : "";
                const roastingOpt = ROASTING_OPTIONS.find((r) => r.value === i.roasting);
                const roastingLabel = hasCoffeePreparationOptions(i.bean) && roastingOpt ? t(roastingOpt.labelKey, roastingOpt.fallback) : "";
                const unitPrice = parseVndPrice(i.variation?.price ?? i.bean.price);
                // Same wholesale tier math the server applies at checkout
                // (wholesaleTierUnitPrice) — a 1kg line past the ≥5kg
                // threshold displays its discounted per-kg rate here too.
                const unitPriceNumber =
                  wholesaleTierUnitPrice(
                    i.bean,
                    i.variation?.weightGrams ?? i.bean.weightGrams,
                    i.quantity,
                  ) ?? unitPrice;
                const lineTotal = unitPriceNumber * i.quantity;
                // A real variation carries its own size label; a still-simple
                // product falls back to the quantity-multiplier total weight.
                const weightLabel =
                  i.variation?.weightLabel ?? formatWeight(i.bean.weightGrams);
                const copy = localizedProductCopy(i.bean, translations, t, locale);
                return (
                  <li
                    key={`${i.bean.slug}-${i.grind}-${i.roasting}-${i.variation?.variationId ?? "base"}`}
                    className="flex items-center gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div
                      className={`relative h-[64px] w-[52px] shrink-0 overflow-hidden rounded-lg ${
                        i.bean.image ? "" : "bg-alt"
                      }`}
                      style={{ maxWidth: 52, maxHeight: 64 }}
                    >
                      {i.bean.image && (
                        <ReliableImage
                          src={i.bean.image}
                          alt={copy.name}
                          width={52}
                          height={64}
                          className="block h-full w-full object-cover"
                        />
                      )}
                      {i.quantity > 1 && (
                        <span className="absolute -top-1 -right-1 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-ink px-1 font-mono text-[10px] text-kraft">
                          {i.quantity}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-display text-[15px] leading-tight text-ink">
                        {copy.name}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[11px] text-body-muted">
                          × {i.quantity}
                        </span>
                        {grindLabel && (
                          <span className="rounded-full border border-border-strong px-2 py-[1px] text-[10px] tracking-[0.03em] text-body-muted uppercase">
                            {grindLabel}
                          </span>
                        )}
                        {roastingLabel && (
                          <span className="rounded-full border border-border-strong px-2 py-[1px] text-[10px] tracking-[0.03em] text-body-muted uppercase">
                            {roastingLabel}
                          </span>
                        )}
                        {weightLabel && (
                          <span className="rounded-full border border-border-strong px-2 py-[1px] text-[10px] tracking-[0.03em] text-body-muted uppercase">
                            {weightLabel}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="shrink-0 font-mono text-[13px] text-ink">
                      {formatVnd(lineTotal)}
                    </div>
                  </li>
                );
              })}
            </ul>

            <div className="border-t border-border pt-4">
              <label className="mb-1.5 block font-mono text-[12px] tracking-[0.05em] text-body-muted uppercase">
                {t("checkout.couponLabel")}
              </label>
              {appliedCouponCode ? (
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[13px] text-ink">{appliedCouponCode}</span>
                  <button
                    type="button"
                    onClick={() => {
                      removeCoupon();
                      setCouponInput("");
                    }}
                    className="text-[12px] tracking-[0.05em] text-orange uppercase hover:text-ink"
                  >
                    {t("checkout.couponRemove")}
                  </button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value)}
                    placeholder={t("checkout.couponPlaceholder")}
                    className="w-full rounded-lg border border-border-strong bg-transparent px-3 py-[8px] text-[16px] uppercase"
                  />
                  <button
                    type="button"
                    disabled={!couponInput.trim() || coupon.status === "loading"}
                    onClick={() => applyCoupon(couponInput)}
                    className="min-h-11 shrink-0 rounded-lg border border-border-strong px-3 py-[8px] text-[12px] tracking-[0.05em] uppercase disabled:opacity-40"
                  >
                    {coupon.status === "loading" ? t("checkout.couponApplying") : t("checkout.couponApply")}
                  </button>
                </div>
              )}
              {submitAttempted && !newWardId && <p className="mt-1 text-[12px] text-orange-dark">{t("checkout.fieldRequired", "Please choose a ward or commune.")}</p>}
              {appliedCouponCode && coupon.status === "ready" && !typedCodeApplied && (
                <p className="mt-1.5 text-[12px] text-orange-dark">
                  {coupon.message ?? t("checkout.errorGeneric")}
                </p>
              )}
              {coupon.status === "error" && (
                <p className="mt-1.5 text-[12px] text-orange-dark">
                  {coupon.message ?? t("checkout.errorGeneric")}
                </p>
              )}
              {autoAppliedCoupons.length > 0 && (
                <p className="mt-1.5 text-[12px] text-orange-dark">{t("checkout.couponAutoApplied")}</p>
              )}
              {freeShippingCoupon && (
                <p className="mt-1 text-[12px] font-medium text-orange-dark">
                  {freeShippingCoupon.code} · {t("checkout.freeShippingApplied")}
                </p>
              )}
            </div>

            <div className="space-y-2 border-t border-border pt-4 font-mono text-[14px]">
              {fee.status === "ready" ? (
                <>
                  <Row label={t("checkout.subtotal")} value={formatVnd(fee.subtotal)} />
                  <Row
                    label={t("checkout.shippingFee")}
                    value={fee.shippingFee === 0 ? t("checkout.freeShipping") : formatVnd(fee.shippingFee)}
                  />
                  {fee.discountAmount > 0 && (
                    <Row label={t("checkout.discount")} value={`−${formatVnd(fee.discountAmount)}`} />
                  )}
                  <Row label={t("checkout.vatBase", "VAT base")} value={formatVnd(fee.vatBase)} />
                  <Row label={`VAT (${fee.vatRate}%)`} value={formatVnd(fee.vatAmount)} />
                  <div className="flex justify-between border-t border-border pt-2 text-[18px]">
                    <span>{t("checkout.total")}</span>
                    <span>
                      {formatVnd(fee.total)}
                    </span>
                  </div>
                </>
              ) : fee.status === "loading" ? (
                <p className="text-body-muted">{t("checkout.calculatingFee")}</p>
              ) : fee.status === "error" ? (
                <div id="checkout-shipping" className="space-y-2 text-orange-dark">
                  <p>{fee.message}</p>
                  <button type="button" onClick={() => setFeeRetryKey((key) => key + 1)} className="min-h-11 rounded-full border border-border-strong px-4 text-[12px] uppercase underline underline-offset-2">{t("common.retry", "Try again")}</button>
                </div>
              ) : (
                <p id="checkout-shipping" className="text-body-muted">
                  {addressComplete && streetAddress.trim() ? t("checkout.shippingFeePending", "Shipping fee has not been confirmed yet.") : t("checkout.selectAddressForFee")}
                </p>
              )}
            </div>

            <fieldset className="mt-6 space-y-2 border-t border-border pt-4">
              <legend className="mb-2 font-mono text-[12px] tracking-[0.1em] text-orange-dark uppercase">
                {t("checkout.paymentMethod.label")}
              </legend>
              <label className="flex cursor-pointer items-start gap-2 text-[13px]">
                <input
                  type="radio"
                  name="paymentMethod"
                  value="cod"
                  checked={paymentMethod === "cod"}
                  onChange={() => selectPayment("cod")}
                  className="mt-[3px]"
                />
                <span>{t("checkout.paymentMethod.cod")}</span>
              </label>
              <label className="flex cursor-pointer items-start gap-2 text-[13px]">
                <input
                  type="radio"
                  name="paymentMethod"
                  value="sepay"
                  checked={paymentMethod === "sepay"}
                  onChange={() => selectPayment("sepay")}
                  className="mt-[3px]"
                />
                <span>{t("checkout.paymentMethod.sepay")}</span>
              </label>
            </fieldset>

            <p className="mt-4 text-[12px] leading-[1.5] text-body-muted">
              {paymentMethod === "sepay" ? t("checkout.sepayNotice") : t("checkout.codNotice")}
            </p>

            {vatChange && (
              <div
                id="checkout-vat-change"
                role="alert"
                tabIndex={-1}
                className="mt-4 space-y-2 rounded-lg border border-orange/50 bg-alt p-3 text-[13px] text-ink"
              >
                <p>
                  {t("checkout.vatRateChanged", "The VAT rate changed while you were checking out. Review the updated total and confirm to continue.")}{" "}
                  <span className="font-mono">VAT {vatChange.rate}%</span>
                </p>
                <button
                  type="button"
                  disabled={fee.status !== "ready" || fee.vatRate !== vatChange.rate}
                  onClick={() => setVatChange(null)}
                  className="min-h-11 rounded-full border border-border-strong px-4 text-[12px] tracking-[0.05em] uppercase disabled:opacity-40"
                >
                  {t("checkout.vatConfirm", "Confirm updated total")}
                </button>
              </div>
            )}

            {submitError && (
              <p role="alert" className="mt-4 text-[13px] text-orange-dark">{submitError}</p>
            )}

            <div className="mt-6">
              <Turnstile
                key={captchaKey}
                action="checkout"
                onVerify={(token) => { setTurnstileToken(token); setTurnstileError(false); }}
                onError={() => { setTurnstileToken(""); setTurnstileError(true); trackCheckoutError("turnstile", "verification", locale); }}
              />
              {turnstileError && <p id="checkout-verification" role="alert" className="mt-2 text-[12px] text-orange-dark">{t("checkout.verificationError", "Order verification needs to be refreshed. Please try again.")}</p>}
            </div>

            <button
              type="submit"
              disabled={submitting || !!vatChange}
              aria-busy={submitting}
              className="mt-4 w-full cursor-pointer rounded-full border-[1.5px] border-ink bg-ink px-[26px] py-[13px] text-center text-[13px] tracking-[0.08em] text-kraft uppercase transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {submitting && (
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="mr-2 inline-block size-4 animate-spin align-[-3px] motion-reduce:animate-none"
                  fill="none"
                >
                  <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.3" strokeWidth="3" />
                  <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeLinecap="round" strokeWidth="3" />
                </svg>
              )}
              {submitting
                ? t("checkout.placingOrder")
                : paymentMethod === "sepay"
                  ? t("checkout.continueToPayment")
                  : t("checkout.placeOrder")}
            </button>
            {submitAttempted && invalidCheckoutFields.some((field) => field.id === "checkout-verification") && !turnstileError && (
              <p id="checkout-verification" className="mt-2 text-[12px] text-body-muted">{t("checkout.verificationPending", "Complete order verification to continue.")}</p>
            )}
          </div>
        </div>
      </form>

      <CheckoutDraftGuard
        active={items.length > 0}
        dirty={draftDirty}
        data={draftData}
        allowLeaveRef={leaveAllowedRef}
      />
    </div>
  );
}

function clearCheckoutTiming() {
  try {
    sessionStorage.removeItem("epic.checkout.codStartedAt");
  } catch {
    // Browser storage can be disabled; checkout itself can still continue.
  }
}

function Field({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-[12px] text-body-muted">
        {label}
        {required && (
          <span className="ml-0.5 text-orange-dark" aria-hidden="true">
            *
          </span>
        )}
      </span>
      {children}
    </label>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <span className="text-body-muted">{label}</span>
      <span>{value}</span>
    </div>
  );
}

const selectClassName =
  "w-full rounded-lg border border-border-strong bg-transparent px-3 py-[10px] text-[16px] disabled:opacity-40";

function DisabledSelect({ id, placeholder }: { id?: string; placeholder: string }) {
  return (
    <select id={id} disabled value="" className={selectClassName}>
      <option value="">{placeholder}</option>
    </select>
  );
}

type NewProvince = { code: string; name: string };
type NewWard = { code: string; name: string };

/**
 * Post-2025-merger (new format) province picker — a searchable combobox over
 * the government's 34-province list, served from bundled data by
 * /api/viettelpost/new-provinces. Type to filter (accent-insensitive), or
 * pick from the full list shown on focus. Codes are the government's own
 * (ViettelPost resolves the province name against its live master data
 * server-side).
 */
function NewProvinceSelect({
  id,
  value,
  onChange,
  placeholder,
}: {
  id: string;
  value: string;
  onChange: (id: string, name: string) => void;
  placeholder: string;
}) {
  const [provinces, setProvinces] = useState<NewProvince[]>([]);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const blurTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queryRef = useRef("");
  const listboxId = useId();

  useEffect(() => {
    let cancelled = false;
    fetch("/api/viettelpost/new-provinces")
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled) setProvinces(Array.isArray(data) ? data : []);
      })
      .catch(() => {
        if (!cancelled) setProvinces([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (blurTimeout.current) clearTimeout(blurTimeout.current);
    };
  }, []);

  // With only 34 provinces, show the whole list until the user starts typing.
  const suggestions = useMemo(
    () => (query.trim() ? filterWards(provinces, query) : provinces),
    [provinces, query],
  );

  function selectProvince(p: NewProvince) {
    onChange(p.code, p.name);
    queryRef.current = p.name;
    setQuery(p.name);
    setOpen(false);
    setActiveIndex(-1);
  }

  function handleInputChange(text: string) {
    queryRef.current = text;
    setQuery(text);
    setOpen(true);
    setActiveIndex(filterWards(provinces, text).length > 0 ? 0 : -1);
    const exact = provinces.find((p) => normalizeVN(p.name) === normalizeVN(text));
    if (exact) {
      onChange(exact.code, exact.name);
    } else if (value) {
      onChange("", "");
    }
  }

  function handleBlur() {
    blurTimeout.current = setTimeout(() => {
      const exact = provinces.find((p) => normalizeVN(p.name) === normalizeVN(query));
      if (!exact && value) onChange("", "");
      setOpen(false);
    }, 150);
  }

  return (
    <span className="relative block">
      <input
        id={id}
        type="text"
        required
        autoComplete="off"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open && suggestions.length > 0}
        aria-controls={listboxId}
        value={query}
        placeholder={placeholder}
        onChange={(e) => handleInputChange(e.target.value)}
        onFocus={() => {
          if (blurTimeout.current) clearTimeout(blurTimeout.current);
          setOpen(true);
        }}
        onBlur={handleBlur}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
            setActiveIndex((i) => Math.min(i + 1, suggestions.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActiveIndex((i) => Math.max(i - 1, 0));
          } else if (e.key === "Enter") {
            if (open && activeIndex >= 0 && suggestions[activeIndex]) {
              e.preventDefault();
              selectProvince(suggestions[activeIndex]);
            }
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
        className={selectClassName}
      />
      {open && suggestions.length > 0 && (
        <ul
          id={listboxId}
          role="listbox"
          className="absolute inset-x-0 top-full z-10 mt-1 max-h-[260px] overflow-y-auto rounded-xl border border-border-strong bg-kraft shadow-lg"
        >
          {suggestions.map((p, i) => (
            <li
              key={p.code}
              role="option"
              aria-selected={i === activeIndex}
              onMouseDown={(e) => {
                e.preventDefault();
                selectProvince(p);
              }}
              onMouseEnter={() => setActiveIndex(i)}
              className={`cursor-pointer overflow-hidden text-ellipsis whitespace-nowrap px-3 py-2 text-[14px] ${
                i === activeIndex ? "bg-ink text-kraft" : "text-ink"
              }`}
            >
              {p.name}
            </li>
          ))}
        </ul>
      )}
    </span>
  );
}

/**
 * Post-2025-merger (new format) ward picker — searchable combobox over the
 * new-format wards of the chosen province (2-tier: no district tier), fed by
 * /api/viettelpost/new-wards.
 */
function NewWardSelect({
  id,
  provinceId,
  value,
  onChange,
  placeholder,
}: {
  id: string;
  provinceId: string;
  value: string;
  onChange: (code: string, name: string) => void;
  placeholder: string;
}) {
  const [wards, setWards] = useState<NewWard[]>([]);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const blurTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queryRef = useRef("");
  const listboxId = useId();

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/viettelpost/new-wards?provinceId=${provinceId}`)
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        const list = Array.isArray(data) ? data : [];
        setWards(list);
        setActiveIndex(filterWards(list, queryRef.current).length > 0 ? 0 : -1);
      })
      .catch(() => {
        if (!cancelled) setWards([]);
      });
    return () => {
      cancelled = true;
    };
  }, [provinceId]);

  useEffect(() => {
    return () => {
      if (blurTimeout.current) clearTimeout(blurTimeout.current);
    };
  }, []);

  const suggestions = useMemo(() => filterWards(wards, query), [wards, query]);

  function selectWard(w: NewWard) {
    onChange(w.code, w.name);
    queryRef.current = w.name;
    setQuery(w.name);
    setOpen(false);
    setActiveIndex(-1);
  }

  function handleInputChange(text: string) {
    queryRef.current = text;
    setQuery(text);
    setOpen(true);
    setActiveIndex(filterWards(wards, text).length > 0 ? 0 : -1);
    const exact = wards.find((w) => normalizeVN(w.name) === normalizeVN(text));
    if (exact) {
      onChange(exact.code, exact.name);
    } else if (value) {
      onChange("", "");
    }
  }

  function handleBlur() {
    blurTimeout.current = setTimeout(() => {
      const exact = wards.find((w) => normalizeVN(w.name) === normalizeVN(query));
      if (!exact && value) onChange("", "");
      setOpen(false);
    }, 150);
  }

  return (
    <span className="relative block">
      <input
        id={id}
        type="text"
        required
        autoComplete="off"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open && suggestions.length > 0}
        aria-controls={listboxId}
        value={query}
        placeholder={placeholder}
        onChange={(e) => handleInputChange(e.target.value)}
        onFocus={() => {
          if (blurTimeout.current) clearTimeout(blurTimeout.current);
          if (query) setOpen(true);
        }}
        onBlur={handleBlur}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
            setActiveIndex((i) => Math.min(i + 1, suggestions.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActiveIndex((i) => Math.max(i - 1, 0));
          } else if (e.key === "Enter") {
            if (open && activeIndex >= 0 && suggestions[activeIndex]) {
              e.preventDefault();
              selectWard(suggestions[activeIndex]);
            }
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
        className={selectClassName}
      />
      {open && suggestions.length > 0 && (
        <ul
          id={listboxId}
          role="listbox"
          className="absolute inset-x-0 top-full z-10 mt-1 max-h-[260px] overflow-y-auto rounded-xl border border-border-strong bg-kraft shadow-lg"
        >
          {suggestions.map((w, i) => (
            <li
              key={w.code}
              role="option"
              aria-selected={i === activeIndex}
              onMouseDown={(e) => {
                e.preventDefault();
                selectWard(w);
              }}
              onMouseEnter={() => setActiveIndex(i)}
              className={`cursor-pointer overflow-hidden text-ellipsis whitespace-nowrap px-3 py-2 text-[14px] ${
                i === activeIndex ? "bg-ink text-kraft" : "text-ink"
              }`}
            >
              {w.name}
            </li>
          ))}
        </ul>
      )}
    </span>
  );
}

/**
 * Accent-insensitive normalization for matching/ranking Vietnamese ward
 * names as the user types — mirrors the `normalizeVN()` used by the WP
 * plugin's admin ward combo (assets/admin.js): NFD-decompose, strip
 * combining marks, fold đ/Đ, lowercase, trim.
 */
function normalizeVN(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

/**
 * Ranks wards for a live suggestion list: prefix matches first, then by
 * where the match falls, then shorter names, then alphabetically. Capped
 * at 30 results so a 100+ ward province list (e.g. Hà Nội post-merger)
 * doesn't render an unbounded dropdown.
 */
function filterWards<T extends { name: string }>(wards: T[], query: string): T[] {
  const q = normalizeVN(query);
  if (!q) return [];
  const nameOf = (item: T): string => item.name;
  const scored: { item: T; rank: number; index: number; length: number }[] = [];
  for (const item of wards) {
    const normName = normalizeVN(nameOf(item));
    const index = normName.indexOf(q);
    if (index === -1) continue;
    scored.push({ item, rank: index === 0 ? 0 : 1, index, length: normName.length });
  }
  scored.sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    if (a.index !== b.index) return a.index - b.index;
    if (a.length !== b.length) return a.length - b.length;
    return nameOf(a.item).localeCompare(nameOf(b.item));
  });
  return scored.slice(0, 30).map((s) => s.item);
}
