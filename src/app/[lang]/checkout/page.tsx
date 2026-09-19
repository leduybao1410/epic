"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { useCart } from "@/components/CartContext";
import { useAuth } from "@/context/AuthContext";
import { useI18n } from "@/i18n/use-locale";
import { useLocale } from "@/context/LocaleContext";
import { useLocalizedPath } from "@/hooks/useLocalizedPath";
import { formatVnd, parseVndPrice } from "@/lib/currency";
import { GRIND_OPTIONS, ROASTING_OPTIONS, wholesaleTierUnitPrice } from "@/lib/data";
import { Turnstile } from "@/components/Turnstile";
import { cartValue, trackAddPaymentInfo, trackAddShippingInfo, trackBeginCheckout } from "@/lib/analytics";
import {
  buildReceiptItems,
  saveOrderReceipt,
  saveOrderSnapshot,
} from "@/lib/orderReceipt";

type GhnProvince = { ProvinceID: number; ProvinceName: string };
type GhnDistrict = { DistrictID: number; ProvinceID: number; DistrictName: string };
type GhnWard = { WardCode: string; DistrictID: number; WardName: string };

type FeeState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; subtotal: number; shippingFee: number; total: number }
  | { status: "error"; message: string };

/**
 * Line-item pack weight for the order summary, e.g. "250g" or "1kg" — grams
 * below 1000 render as-is, 1000+ switches to kg (trimmed of a trailing
 * ".0"). Computed from `bean.weightGrams × quantity`, the same figure GHN
 * shipping fees are already based on (see `cartWeightGrams` in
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
  const { t } = useI18n();
  const { locale } = useLocale();
  const localizedPath = useLocalizedPath();
  const router = useRouter();
  const { session, loading: sessionLoading } = useAuth();

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [streetAddress, setStreetAddress] = useState("");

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

  const [provinceId, setProvinceId] = useState<number | "">("");
  const [provinceName, setProvinceName] = useState("");
  const [districtId, setDistrictId] = useState<number | "">("");
  const [districtName, setDistrictName] = useState("");
  const [wardCode, setWardCode] = useState("");
  const [wardName, setWardName] = useState("");

  // Address structure: "old" is the pre-merger 3-tier layout GHN's API still
  // speaks (province/district/ward); "new" is the post-2025-merger 2-tier
  // layout (province/ward, no district) which gets converted back to old GHN
  // codes server-side before fee/order/booking. Mirrors the
  // epic-ghn-shipping wp-admin plugin's new/old address pickers.
  const [addressStructure, setAddressStructure] = useState<"old" | "new">("old");
  const [newProvinceId, setNewProvinceId] = useState("");
  const [newProvinceName, setNewProvinceName] = useState("");
  const [newWardId, setNewWardId] = useState("");
  const [newWardName, setNewWardName] = useState("");
  const [legacyChoices, setLegacyChoices] = useState<{ index: number; label: string }[] | null>(null);
  const [legacyCandidateIndex, setLegacyCandidateIndex] = useState<number | "">("");

  const [fee, setFee] = useState<FeeState>({ status: "idle" });

  // Coupon code/quote itself lives in CartContext (shared with the cart
  // sidebar's own code input — applying or removing it in either place
  // updates both). `couponInput` here is just this page's own draft text
  // for the field, only committed via applyCoupon() on click.
  const [couponInput, setCouponInput] = useState("");

  const [paymentMethod, setPaymentMethod] = useState<"cod" | "sepay">("cod");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [captchaKey, setCaptchaKey] = useState(0);
  const beganCheckoutRef = useRef(false);
  const shippingInfoSentRef = useRef(false);

  // GA4 funnel — fire begin_checkout once when the page mounts with a
  // non-empty bag.
  useEffect(() => {
    if (items.length === 0 || beganCheckoutRef.current) return;
    beganCheckoutRef.current = true;
    trackBeginCheckout(items);
  }, [items]);

  // GA4 funnel — fire add_shipping_info the first time a real fee resolves
  // (the total includes the shipping cost at this point).
  useEffect(() => {
    if (fee.status !== "ready" || shippingInfoSentRef.current) return;
    shippingInfoSentRef.current = true;
    trackAddShippingInfo(
      items,
      fee.total,
      fee.shippingFee === 0 ? "Free shipping" : "Standard",
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fee]);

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

  // GA4 funnel — add_payment_info on the radio selection. Only fires on a
  // real user click (the initial "cod" default is skipped), so it measures
  // the moment the payment decision is actually made.
  function selectPayment(method: "cod" | "sepay") {
    setPaymentMethod(method);
    const value = fee.status === "ready" ? fee.total : cartValue(items);
    trackAddPaymentInfo(items, value, method);
  }

  function handleProvinceChange(id: number | "", province: string) {
    setProvinceId(id);
    setProvinceName(province);
    setDistrictId("");
    setDistrictName("");
    setWardCode("");
    setWardName("");
    setFee({ status: "idle" });
  }

  function handleDistrictChange(id: number | "", district: string) {
    setDistrictId(id);
    setDistrictName(district);
    setWardCode("");
    setWardName("");
    setFee({ status: "idle" });
  }

  function handleWardChange(code: string, ward: string) {
    setWardCode(code);
    setWardName(ward);
  }

  function handleStructureChange(structure: "old" | "new") {
    setAddressStructure(structure);
    setLegacyChoices(null);
    setLegacyCandidateIndex("");
    setFee({ status: "idle" });
  }

  function handleNewProvinceChange(id: string, name: string) {
    setNewProvinceId(id);
    setNewProvinceName(name);
    setNewWardId("");
    setNewWardName("");
    setLegacyChoices(null);
    setLegacyCandidateIndex("");
    setFee({ status: "idle" });
  }

  function handleNewWardChange(id: string, name: string) {
    setNewWardId(id);
    setNewWardName(name);
    setLegacyChoices(null);
    setLegacyCandidateIndex("");
    setFee({ status: "idle" });
  }

  // Live shipping fee — only runs once a full address + non-empty cart are
  // in place; resetting to "idle" when the address is incomplete happens in
  // the onChange handlers above (user interaction), not here. Handles both
  // address structures: the old 3-tier (district/ward codes sent directly)
  // and the new 2-tier (province/ward codes, converted server-side to old
  // GHN codes; when the conversion is ambiguous the API returns a choice
  // list instead of a fee until the customer picks one).
  useEffect(() => {
    if (cartLines.length === 0) return;
    if (addressStructure === "old") {
      if (districtId === "" || !wardCode) return;
    } else {
      if (!newProvinceId || !newWardId) return;
    }

    let cancelled = false;
    // Standard fetch-in-effect loading indicator: this is the "notify React
    // a request has started" half of synchronizing with an external system
    // (the GHN fee API); the result is applied asynchronously below.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setFee({ status: "loading" });

    const payload =
      addressStructure === "old"
        ? {
            toDistrictId: districtId,
            toWardCode: wardCode,
            items: cartLines,
          }
        : {
            newProvinceCode: newProvinceId,
            newWardCode: newWardId,
            ...(legacyCandidateIndex === ""
              ? {}
              : { legacyCandidateIndex: Number(legacyCandidateIndex) }),
            items: cartLines,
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
        if (data.ambiguous) {
          // New-format ward spans multiple pre-merger districts — hold the
          // fee until the customer picks one below.
          setLegacyChoices(Array.isArray(data.choices) ? data.choices : []);
          setFee({ status: "idle" });
          return;
        }
        setLegacyChoices(null);
        setFee({
          status: "ready",
          subtotal: data.subtotal,
          shippingFee: data.shippingFee,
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
  }, [addressStructure, districtId, wardCode, newProvinceId, newWardId, legacyCandidateIndex, cartKey]);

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

  const addressComplete =
    addressStructure === "old"
      ? provinceId !== "" && districtId !== "" && !!wardCode
      : !!newProvinceId &&
        !!newWardId &&
        // A district_confident new ward needs no disambiguation; an ambiguous
        // one is only shippable once a pre-merger district is picked.
        (legacyChoices === null || legacyCandidateIndex !== "");

  const canSubmit =
    items.length > 0 &&
    name.trim() &&
    phone.trim() &&
    streetAddress.trim() &&
    addressComplete &&
    fee.status === "ready" &&
    !!turnstileToken &&
    !submitting;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setSubmitError(null);

    const endpoint = paymentMethod === "sepay" ? "/api/sepay/checkout" : "/api/checkout";

    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customer: { name, phone, email: email || undefined },
          address: {
            structure: addressStructure,
            ...(addressStructure === "old"
              ? {
                  provinceId,
                  provinceName,
                  districtId,
                  districtName,
                  wardCode,
                  wardName,
                }
              : {
                  newProvinceCode: newProvinceId,
                  newProvinceName,
                  newWardCode: newWardId,
                  newWardName,
                  ...(legacyCandidateIndex === ""
                    ? {}
                    : { legacyCandidateIndex: Number(legacyCandidateIndex) }),
                }),
            streetAddress,
          },
          items: cartLines,
          couponCode: appliedCouponCode || undefined,
          turnstileToken,
          locale,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        // Tokens are single-use — remount the widget so the visitor gets a
        // fresh challenge on their next attempt.
        setCaptchaKey((k) => k + 1);
        setSubmitError(data?.error ?? t("checkout.errorGeneric"));
        setSubmitting(false);
        return;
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
            ward: addressStructure === "old" ? wardName : newWardName,
            district: addressStructure === "old" ? districtName : "",
            province: addressStructure === "old" ? provinceName : newProvinceName,
          },
          items: buildReceiptItems(items),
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
        total: data.total ?? 0,
        couponCodes: data.couponCodes ?? [],
        paymentMethod: "cod",
        customer: { name, phone, email: email || undefined },
        address: {
          street: streetAddress,
          ward: addressStructure === "old" ? wardName : newWardName,
          district: addressStructure === "old" ? districtName : "",
          province: addressStructure === "old" ? provinceName : newProvinceName,
        },
        items: buildReceiptItems(items),
        warning: data.warning ? true : undefined,
      });

      const params = new URLSearchParams({
        order: data.orderNumber ?? "",
        tracking: data.trackingCode ?? "",
        eta: data.eta ?? "",
        total: String(data.total ?? 0),
      });
      if (data.warning) params.set("warning", "1");
      router.push(`${localizedPath("/checkout/success")}?${params.toString()}`);
    } catch {
      setSubmitError(t("checkout.errorGeneric"));
      setSubmitting(false);
    }
  }

  if (items.length === 0) {
    return (
      <div className="px-14 pt-[76px] pb-24">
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
    <div className="px-14 pt-[76px] pb-24">
      <h1 className="mb-10 font-display text-[52px] leading-[1.02] font-normal">
        {t("checkout.title")}
      </h1>

      <form onSubmit={handleSubmit} className="grid max-w-[960px] grid-cols-1 gap-12 md:grid-cols-2">
        <div className="space-y-8">
          <fieldset className="space-y-4">
            <legend className="mb-1 font-mono text-[12px] tracking-[0.1em] text-orange-dark uppercase">
              {t("checkout.contact")}
            </legend>
            {session && (
              <p className="text-[12px] text-body-muted">
                {t("checkout.signedInAs")} {session.email}
              </p>
            )}
            <Field label={t("checkout.name")}>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-lg border border-border-strong bg-transparent px-3 py-[10px] text-[14px]"
              />
            </Field>
            <Field label={t("checkout.phone")}>
              <input
                required
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full rounded-lg border border-border-strong bg-transparent px-3 py-[10px] text-[14px]"
              />
            </Field>
            <Field label={t("checkout.email")}>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-border-strong bg-transparent px-3 py-[10px] text-[14px]"
              />
            </Field>
          </fieldset>

          <fieldset className="space-y-4">
            <legend className="mb-1 font-mono text-[12px] tracking-[0.1em] text-orange-dark uppercase">
              {t("checkout.address")}
            </legend>

            <p className="rounded-lg border border-border bg-alt px-3 py-[10px] text-[12px] leading-[1.5] text-body-muted">
              {t("checkout.vietnamNotice")}
            </p>

            <div className="space-y-1">
              <span className="block text-[12px] text-body-muted">{t("checkout.structure")}</span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleStructureChange("old")}
                  aria-pressed={addressStructure === "old"}
                  className={`rounded-full border-[1.5px] px-[16px] py-[8px] text-[12px] tracking-[0.04em] uppercase transition-colors ${
                    addressStructure === "old"
                      ? "border-ink bg-ink text-kraft"
                      : "border-border-strong text-body-muted hover:border-ink hover:text-ink"
                  }`}
                >
                  {t("checkout.structureOld")}
                </button>
                <button
                  type="button"
                  onClick={() => handleStructureChange("new")}
                  aria-pressed={addressStructure === "new"}
                  className={`rounded-full border-[1.5px] px-[16px] py-[8px] text-[12px] tracking-[0.04em] uppercase transition-colors ${
                    addressStructure === "new"
                      ? "border-ink bg-ink text-kraft"
                      : "border-border-strong text-body-muted hover:border-ink hover:text-ink"
                  }`}
                >
                  {t("checkout.structureNew")}
                </button>
              </div>
              <p className="text-[12px] leading-[1.5] text-body-muted">
                {addressStructure === "old"
                  ? t("checkout.structureOldHint")
                  : t("checkout.structureNewHint")}
              </p>
            </div>

            {addressStructure === "old" ? (
              <>
                <Field label={t("checkout.province")}>
                  <ProvinceSelect
                    value={provinceId}
                    onChange={handleProvinceChange}
                    placeholder={t("checkout.selectProvince")}
                  />
                </Field>

                <Field label={t("checkout.district")}>
                  {provinceId === "" ? (
                    <DisabledSelect placeholder={t("checkout.selectDistrictFirst")} />
                  ) : (
                    <DistrictSelect
                      key={provinceId}
                      provinceId={provinceId}
                      value={districtId}
                      onChange={handleDistrictChange}
                      placeholder={t("checkout.selectDistrict")}
                    />
                  )}
                </Field>

                <Field label={t("checkout.ward")}>
                  {districtId === "" ? (
                    <DisabledSelect placeholder={t("checkout.selectWardFirst")} />
                  ) : (
                    <WardSelect
                      key={districtId}
                      districtId={districtId}
                      value={wardCode}
                      onChange={handleWardChange}
                      placeholder={t("checkout.searchWard")}
                    />
                  )}
                </Field>
              </>
            ) : (
              <>
                <Field label={t("checkout.newProvince")}>
                  <NewProvinceSelect
                    value={newProvinceId}
                    onChange={handleNewProvinceChange}
                    placeholder={t("checkout.selectNewProvince")}
                  />
                </Field>

                <Field label={t("checkout.newWard")}>
                  {newProvinceId === "" ? (
                    <DisabledSelect placeholder={t("checkout.selectNewProvinceFirst")} />
                  ) : (
                    <NewWardSelect
                      key={newProvinceId}
                      provinceId={newProvinceId}
                      value={newWardId}
                      onChange={handleNewWardChange}
                      placeholder={t("checkout.searchNewWard")}
                    />
                  )}
                </Field>

                {legacyChoices && legacyChoices.length > 0 && (
                  <Field label={t("checkout.legacyDistrict")}>
                    <select
                      required
                      value={legacyCandidateIndex}
                      onChange={(e) =>
                        setLegacyCandidateIndex(e.target.value ? Number(e.target.value) : "")
                      }
                      className={selectClassName}
                    >
                      <option value="">{t("checkout.selectLegacyDistrict")}</option>
                      {legacyChoices.map((c) => (
                        <option key={c.index} value={c.index}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                    <p className="mt-1 text-[12px] leading-[1.5] text-body-muted">
                      {t("checkout.legacyDistrictHint")}
                    </p>
                  </Field>
                )}
              </>
            )}

            <Field label={t("checkout.street")}>
              <input
                required
                value={streetAddress}
                onChange={(e) => setStreetAddress(e.target.value)}
                placeholder={t("checkout.streetPlaceholder")}
                className="w-full rounded-lg border border-border-strong bg-transparent px-3 py-[10px] text-[14px]"
              />
            </Field>
          </fieldset>
        </div>

        <div>
          <div className="rounded-2xl border border-border p-6">
            <h2 className="mb-4 font-mono text-[12px] tracking-[0.1em] text-orange-dark uppercase">
              {t("checkout.orderSummary")}
            </h2>

            <ul className="mb-4 -mt-1 divide-y divide-border">
              {items.map((i) => {
                const grindOpt = GRIND_OPTIONS.find((g) => g.value === i.grind);
                const grindLabel = grindOpt ? t(grindOpt.labelKey, grindOpt.fallback) : "";
                const roastingOpt = ROASTING_OPTIONS.find((r) => r.value === i.roasting);
                const roastingLabel = roastingOpt ? t(roastingOpt.labelKey, roastingOpt.fallback) : "";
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
                  i.variation?.weightLabel ?? formatWeight(i.bean.weightGrams * i.quantity);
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
                        <Image
                          src={i.bean.image}
                          alt={i.bean.name}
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
                        {i.bean.name}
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
                    className="w-full rounded-lg border border-border-strong bg-transparent px-3 py-[8px] text-[13px] uppercase"
                  />
                  <button
                    type="button"
                    disabled={!couponInput.trim() || coupon.status === "loading"}
                    onClick={() => applyCoupon(couponInput)}
                    className="shrink-0 rounded-lg border border-border-strong px-3 py-[8px] text-[12px] tracking-[0.05em] uppercase disabled:opacity-40"
                  >
                    {coupon.status === "loading" ? t("checkout.couponApplying") : t("checkout.couponApply")}
                  </button>
                </div>
              )}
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
            </div>

            <div className="space-y-2 border-t border-border pt-4 font-mono text-[14px]">
              {fee.status === "ready" ? (
                <>
                  <Row label={t("checkout.subtotal")} value={formatVnd(fee.subtotal)} />
                  <Row
                    label={t("checkout.shippingFee")}
                    value={fee.shippingFee === 0 ? t("checkout.freeShipping") : formatVnd(fee.shippingFee)}
                  />
                  {coupon.status === "ready" && coupon.discountAmount > 0 && (
                    <Row label={t("checkout.discount")} value={`−${formatVnd(coupon.discountAmount)}`} />
                  )}
                  <div className="flex justify-between border-t border-border pt-2 text-[18px]">
                    <span>{t("checkout.total")}</span>
                    <span>
                      {formatVnd(
                        fee.total - (coupon.status === "ready" ? coupon.discountAmount : 0),
                      )}
                    </span>
                  </div>
                </>
              ) : fee.status === "loading" ? (
                <p className="text-body-muted">{t("checkout.calculatingFee")}</p>
              ) : fee.status === "error" ? (
                <p className="text-orange-dark">{fee.message}</p>
              ) : (
                <p className="text-body-muted">{t("checkout.selectAddressForFee")}</p>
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

            {submitError && (
              <p className="mt-4 text-[13px] text-orange-dark">{submitError}</p>
            )}

            <div className="mt-6">
              <Turnstile key={captchaKey} action="checkout" onVerify={setTurnstileToken} />
            </div>

            <button
              type="submit"
              disabled={!canSubmit}
              className="mt-4 w-full cursor-pointer rounded-full border-[1.5px] border-ink bg-ink px-[26px] py-[13px] text-center text-[13px] tracking-[0.08em] text-kraft uppercase transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {submitting
                ? t("checkout.placingOrder")
                : paymentMethod === "sepay"
                  ? t("checkout.continueToPayment")
                  : t("checkout.placeOrder")}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[12px] text-body-muted">{label}</span>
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
  "w-full rounded-lg border border-border-strong bg-transparent px-3 py-[10px] text-[14px] disabled:opacity-40";

function DisabledSelect({ placeholder }: { placeholder: string }) {
  return (
    <select disabled value="" className={selectClassName}>
      <option value="">{placeholder}</option>
    </select>
  );
}

/**
 * Each cascading select owns its own fetched list. The parent renders a
 * fresh instance (via `key`) whenever the value it depends on changes, so
 * there's no need to imperatively reset list state in an effect — a new
 * mount already starts empty.
 */
function ProvinceSelect({
  value,
  onChange,
  placeholder,
}: {
  value: number | "";
  onChange: (id: number | "", name: string) => void;
  placeholder: string;
}) {
  const [provinces, setProvinces] = useState<GhnProvince[]>([]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/ghn/provinces")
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

  return (
    <select
      required
      value={value}
      onChange={(e) => {
        const id = e.target.value ? Number(e.target.value) : "";
        const p = provinces.find((x) => x.ProvinceID === id);
        onChange(id, p?.ProvinceName ?? "");
      }}
      className={selectClassName}
    >
      <option value="">{placeholder}</option>
      {provinces.map((p) => (
        <option key={p.ProvinceID} value={p.ProvinceID}>
          {p.ProvinceName}
        </option>
      ))}
    </select>
  );
}

type NewProvince = { code: string; name: string };
type NewWard = { code: string; name: string };

/**
 * Post-2025-merger (new format) province picker — the government's 34-province
 * list, served from bundled data by /api/ghn/new-provinces. Codes are the
 * government's own (distinct from GHN's still-old numeric ProvinceIDs).
 */
function NewProvinceSelect({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (id: string, name: string) => void;
  placeholder: string;
}) {
  const [provinces, setProvinces] = useState<NewProvince[]>([]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/ghn/new-provinces")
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

  return (
    <select
      required
      value={value}
      onChange={(e) => {
        const id = e.target.value;
        const p = provinces.find((x) => x.code === id);
        onChange(id, p?.name ?? "");
      }}
      className={selectClassName}
    >
      <option value="">{placeholder}</option>
      {provinces.map((p) => (
        <option key={p.code} value={p.code}>
          {p.name}
        </option>
      ))}
    </select>
  );
}

/**
 * Post-2025-merger (new format) ward picker — searchable combobox over the
 * new-format wards of the chosen province (2-tier: no district tier). Same
 * ranking/UX as WardSelect, but fed by /api/ghn/new-wards.
 */
function NewWardSelect({
  provinceId,
  value,
  onChange,
  placeholder,
}: {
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
    fetch(`/api/ghn/new-wards?provinceId=${provinceId}`)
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

function DistrictSelect({
  provinceId,
  value,
  onChange,
  placeholder,
}: {
  provinceId: number;
  value: number | "";
  onChange: (id: number | "", name: string) => void;
  placeholder: string;
}) {
  const [districts, setDistricts] = useState<GhnDistrict[]>([]);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/ghn/districts?provinceId=${provinceId}`)
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled) setDistricts(Array.isArray(data) ? data : []);
      })
      .catch(() => {
        if (!cancelled) setDistricts([]);
      });
    return () => {
      cancelled = true;
    };
  }, [provinceId]);

  return (
    <select
      required
      value={value}
      onChange={(e) => {
        const id = e.target.value ? Number(e.target.value) : "";
        const d = districts.find((x) => x.DistrictID === id);
        onChange(id, d?.DistrictName ?? "");
      }}
      className={selectClassName}
    >
      <option value="">{placeholder}</option>
      {districts.map((d) => (
        <option key={d.DistrictID} value={d.DistrictID}>
          {d.DistrictName}
        </option>
      ))}
    </select>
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
 * doesn't render an unbounded dropdown. Works for both the GHN master-data
 * shape ({ WardName }) and the new-format shape ({ name }).
 */
function filterWards<T extends { WardName?: string; name?: string }>(
  wards: T[],
  query: string,
): T[] {
  const q = normalizeVN(query);
  if (!q) return [];
  const nameOf = (item: T): string => (item.WardName ? item.WardName : item.name ?? "");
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

/**
 * A district can have dozens of wards, and scrolling a plain <select> to
 * find one is painful — this is the same searchable-combobox treatment
 * applied to the WordPress admin plugin's ward fields: a text input with a
 * live, ranked, accent-insensitive suggestion list (not a native
 * <datalist>, which can't match "Dien Bien" against "Phường Điện Biên").
 * Only an exact match — typed or picked — is ever committed via onChange,
 * so a half-typed search can't silently submit the wrong ward.
 */
function WardSelect({
  districtId,
  value,
  onChange,
  placeholder,
}: {
  districtId: number;
  value: string;
  onChange: (code: string, name: string) => void;
  placeholder: string;
}) {
  const [wards, setWards] = useState<GhnWard[]>([]);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const blurTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queryRef = useRef("");
  const listboxId = useId();

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/ghn/wards?districtId=${districtId}`)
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
  }, [districtId]);

  useEffect(() => {
    return () => {
      if (blurTimeout.current) clearTimeout(blurTimeout.current);
    };
  }, []);

  const suggestions = useMemo(() => filterWards(wards, query), [wards, query]);

  function selectWard(w: GhnWard) {
    onChange(w.WardCode, w.WardName);
    queryRef.current = w.WardName;
    setQuery(w.WardName);
    setOpen(false);
    setActiveIndex(-1);
  }

  function handleInputChange(text: string) {
    queryRef.current = text;
    setQuery(text);
    setOpen(true);
    setActiveIndex(filterWards(wards, text).length > 0 ? 0 : -1);
    const exact = wards.find((w) => normalizeVN(w.WardName) === normalizeVN(text));
    if (exact) {
      onChange(exact.WardCode, exact.WardName);
    } else if (value) {
      onChange("", "");
    }
  }

  function handleBlur() {
    blurTimeout.current = setTimeout(() => {
      // If what's left in the box isn't an exact ward name, don't leave a
      // stale code committed — canSubmit already gates on `value`/wardCode.
      const exact = wards.find((w) => normalizeVN(w.WardName) === normalizeVN(query));
      if (!exact && value) onChange("", "");
      setOpen(false);
    }, 150);
  }

  return (
    <span className="relative block">
      <input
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
              key={w.WardCode}
              role="option"
              aria-selected={i === activeIndex}
              onMouseDown={(e) => {
                // Fires before the input's onBlur — prevents blur from
                // closing/clearing the list before the click registers.
                e.preventDefault();
                selectWard(w);
              }}
              onMouseEnter={() => setActiveIndex(i)}
              className={`cursor-pointer overflow-hidden text-ellipsis whitespace-nowrap px-3 py-2 text-[14px] ${
                i === activeIndex ? "bg-ink text-kraft" : "text-ink"
              }`}
            >
              {w.WardName}
            </li>
          ))}
        </ul>
      )}
    </span>
  );
}
