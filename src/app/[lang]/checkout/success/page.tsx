"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { ReliableImage } from "@/components/ReliableImage";
import { useCart } from "@/components/CartContext";
import { useI18n } from "@/i18n/use-locale";
import { useLocalizedPath } from "@/hooks/useLocalizedPath";
import { formatVnd } from "@/lib/currency";
import { GRIND_OPTIONS, ROASTING_OPTIONS } from "@/lib/data";
import {
  claimPurchaseEvent,
  ANALYTICS_CONSENT_EVENT,
  hasAnalyticsConsent,
  hasClaimedPurchaseEvent,
  receiptToGaItems,
  trackEvent,
  trackPurchase,
} from "@/lib/analytics";
import { loadOrderReceipt, type OrderReceipt } from "@/lib/orderReceipt";
import { readPromotionExposure } from "@/lib/promotion";
import GoogleCustomerReviewsOptIn from "@/components/GoogleCustomerReviewsOptIn";

export default function CheckoutSuccessPage() {
  return (
    <Suspense fallback={null}>
      <CheckoutSuccessContent />
    </Suspense>
  );
}

function CheckoutSuccessContent() {
  const params = useSearchParams();
  const { items, clear } = useCart();
  const { t } = useI18n();
  const localizedPath = useLocalizedPath();
  const clearedRef = useRef(false);
  const purchaseTrackedRef = useRef("");

  const orderNumber = params.get("order") ?? "";
  const urlTracking = params.get("tracking") ?? "";
  const urlEta = params.get("eta") ?? "";
  const urlTotal = Number(params.get("total") ?? 0);
  const hasWarning = params.get("warning") === "1";

  // The rich order receipt (customer, address, line items) was stashed in
  // sessionStorage by the checkout flow right before it redirected here.
  // Read it client-side after mount — if it's missing (reload in a new tab,
  // storage cleared), everything below gracefully falls back to the URL
  // params and renders the simple confirmation instead.
  const [receipt, setReceipt] = useState<OrderReceipt | null>(null);
  const [analyticsAllowed, setAnalyticsAllowed] = useState(false);

  useEffect(() => {
    // Read the existing consent store on mount, then subscribe for changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAnalyticsAllowed(hasAnalyticsConsent());
    const onConsentChange = (event: Event) => {
      setAnalyticsAllowed((event as CustomEvent<"granted" | "denied">).detail === "granted");
    };
    window.addEventListener(ANALYTICS_CONSENT_EVENT, onConsentChange);
    return () => window.removeEventListener(ANALYTICS_CONSENT_EVENT, onConsentChange);
  }, []);

  useEffect(() => {
    if (!orderNumber) return;
    // Reading sessionStorage is the same "synchronize with an external
    // store" pattern CartContext uses to hydrate its cart on mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setReceipt(loadOrderReceipt(orderNumber));
  }, [orderNumber]);

  useEffect(() => {
    if (params.get("measure") !== "cod") return;
    try {
      const startedAt = Number(sessionStorage.getItem("epic.checkout.codStartedAt"));
      if (!Number.isFinite(startedAt) || startedAt <= 0) return;
      sessionStorage.removeItem("epic.checkout.codStartedAt");
      const durationMs = Math.max(0, Date.now() - startedAt);
      console.info("[checkout-client-timing]", { durationMs });
      trackEvent("checkout_latency", { duration_ms: durationMs, payment_method: "cod" });
    } catch {
      // Checkout still succeeds when browser storage is unavailable.
    }
  }, [params]);

  // Clear the cart after arrival. Purchase tracking is receipt-based below,
  // so it does not depend on cart hydration timing.
  useEffect(() => {
    if (clearedRef.current) return;
    if (items.length === 0) return;
    clearedRef.current = true;
    clear();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items]);

  useEffect(() => {
    if (!analyticsAllowed || !orderNumber || !receipt || purchaseTrackedRef.current === orderNumber || hasClaimedPurchaseEvent(orderNumber)) return;
    const gaItems = receiptToGaItems(
      receipt.items,
      items,
      receipt.subtotal,
      receipt.discountAmount,
    );
    const merchandiseValue = gaItems.reduce(
      (sum, item) => sum + (item.price ?? 0) * (item.quantity ?? 1),
      0,
    );
    const exposure = readPromotionExposure();
    const accepted = trackPurchase({
      transactionId: orderNumber,
      value: merchandiseValue,
      shipping: receipt.shippingFee,
      coupon: receipt.couponCodes.join(",") || undefined,
      items: gaItems,
      promotion: exposure ? { promotion_id: exposure.id, creative_slot: exposure.slot } : null,
    });
    if (accepted) {
      purchaseTrackedRef.current = orderNumber;
      claimPurchaseEvent(orderNumber);
    }
  }, [analyticsAllowed, items, orderNumber, receipt]);

  if (!orderNumber) {
    return (
      <div className="px-5 md:px-14 pt-[76px] pb-24">
        <Link
          href={localizedPath("/")}
          className="text-[13px] tracking-[0.08em] text-orange uppercase hover:text-ink"
        >
          {t("checkout.success.backHome")}
        </Link>
      </div>
    );
  }

  const trackingCode = receipt?.trackingCode ?? urlTracking;
  const eta = receipt?.eta ?? urlEta;
  const total = receipt?.total ?? urlTotal;
  const customerName = receipt?.customer.name?.trim() ?? "";
  const itemsList = receipt?.items ?? [];

  return (
    <div className="px-5 md:px-14 pt-[76px] pb-24">
      <GoogleCustomerReviewsOptIn orderId={orderNumber} />
      <div className="mx-auto max-w-[960px]">
        <header className="flex items-start gap-5">
          <div className="mt-1 flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-ink">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-6 w-6 text-kraft"
              aria-hidden="true"
            >
              <path d="M20 6 9 17l-5-5" />
            </svg>
          </div>
          <div>
            <h1 className="font-display text-[52px] leading-[1.02] font-normal">
              {t("checkout.success.title")}
            </h1>
            <p className="mt-3 max-w-[540px] text-[15px] leading-[1.7] text-body-muted">
              {customerName && (
                <>
                  <span className="font-medium text-ink">
                    {t("checkout.success.greeting")} {customerName}!
                  </span>{" "}
                </>
              )}
              {t("checkout.success.body")}
            </p>
          </div>
        </header>

        {hasWarning && (
          <p className="mt-6 max-w-[540px] text-[13px] text-orange-dark">
            {t("checkout.success.manualFollowUp")}
          </p>
        )}

        <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="space-y-6">
            <Card>
              <SectionTitle>{t("checkout.success.orderDetails")}</SectionTitle>
              <div className="mt-4 space-y-3 font-mono text-[14px]">
                <div className="flex items-center justify-between gap-4">
                  <span className="text-body-muted">{t("checkout.success.orderNumber")}</span>
                  <span className="flex items-center gap-2">
                    <span>{orderNumber}</span>
                    <CopyOrderNumber value={orderNumber} />
                  </span>
                </div>
                <Row
                  label={t("checkout.success.paymentMethod")}
                  value={
                    receipt?.paymentMethod === "sepay"
                      ? t("checkout.success.paymentSepay")
                      : t("checkout.success.paymentCod")
                  }
                />
                {trackingCode && <Row label={t("checkout.success.tracking")} value={trackingCode} />}
                {eta && <Row label={t("checkout.success.eta")} value={eta} />}
                {!trackingCode && !eta && (
                  <p className="border-t border-border pt-3 text-[13px] leading-[1.6] text-body-muted">
                    {t("checkout.success.etaPending")}
                  </p>
                )}
              </div>
            </Card>

            {itemsList.length > 0 && (
              <Card>
                <SectionTitle>{t("checkout.success.items")}</SectionTitle>
                <ul className="mt-4 divide-y divide-border">
                  {itemsList.map((item, idx) => {
                    const grindOpt = GRIND_OPTIONS.find((g) => g.value === item.grind);
                    const grindLabel = grindOpt ? t(grindOpt.labelKey, grindOpt.fallback) : "";
                    const roastingOpt = ROASTING_OPTIONS.find((r) => r.value === item.roasting);
                    const roastingLabel = roastingOpt ? t(roastingOpt.labelKey, roastingOpt.fallback) : "";
                    return (
                      <li
                        key={`${item.name}-${idx}`}
                        className="flex items-center gap-3 py-3 first:pt-0 last:pb-0"
                      >
                        <div
                          className={`h-[64px] w-[52px] shrink-0 overflow-hidden rounded-lg ${item.image ? "" : "bg-alt"
                            }`}
                          style={{ maxWidth: 52, maxHeight: 64 }}
                        >
                          {item.image && (
                            <ReliableImage
                              src={item.image}
                              alt={item.name}
                              width={52}
                              height={64}
                              className="block h-full w-full object-cover"
                            />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-display text-[15px] leading-tight text-ink">
                            {item.name}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-[11px] text-body-muted">
                              × {item.quantity}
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
                            {item.packLabel && (
                              <span className="rounded-full border border-border-strong px-2 py-[1px] text-[10px] tracking-[0.03em] text-body-muted uppercase">
                                {item.packLabel}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="shrink-0 font-mono text-[13px] text-ink">
                          {formatVnd(item.lineTotal)}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            )}

            <Card>
              <SectionTitle>{t("checkout.success.total")}</SectionTitle>
              <div className="mt-4 space-y-2 font-mono text-[14px]">
                {receipt ? (
                  <>
                    <Row label={t("checkout.success.subtotal")} value={formatVnd(receipt.subtotal)} />
                    <Row
                      label={t("checkout.success.shipping")}
                      value={
                        receipt.shippingFee === 0
                          ? t("checkout.success.freeShipping")
                          : formatVnd(receipt.shippingFee)
                      }
                    />
                    {receipt.discountAmount > 0 && (
                      <Row
                        label={t("checkout.success.discount")}
                        value={`−${formatVnd(receipt.discountAmount)}`}
                      />
                    )}
                    {receipt.vatBase !== undefined && <Row label={t("checkout.vatBase", "VAT base")} value={formatVnd(receipt.vatBase)} />}
                    {receipt.vatAmount !== undefined && <Row label={`VAT (${receipt.vatRate ?? 8}%)`} value={formatVnd(receipt.vatAmount)} />}
                    {receipt.couponCodes.length > 0 && (
                      <div className="flex justify-between gap-4">
                        <span className="text-body-muted">{t("checkout.success.coupons")}</span>
                        <span className="text-right font-mono text-[13px]">
                          {receipt.couponCodes.join(", ")}
                        </span>
                      </div>
                    )}
                  </>
                ) : null}
                <div
                  className={`flex justify-between text-[18px] ${receipt ? "border-t border-border pt-2" : ""}`}
                >
                  <span>{t("checkout.success.total")}</span>
                  <span>{formatVnd(total)}</span>
                </div>
              </div>
            </Card>
          </div>

          <div className="space-y-6">
            {receipt?.address && (
              <Card>
                <SectionTitle>{t("checkout.success.delivery")}</SectionTitle>
                <dl className="mt-4 space-y-3 text-[14px]">
                  {customerName && (
                    <DetailRow label={t("checkout.success.recipient")} value={customerName} />
                  )}
                  {receipt.customer.phone && (
                    <DetailRow label={t("checkout.success.phone")} value={receipt.customer.phone} />
                  )}
                  {receipt.customer.email && (
                    <DetailRow label={t("checkout.success.email")} value={receipt.customer.email} />
                  )}
                  <DetailRow
                    label={t("checkout.success.address")}
                    value={formatAddress(receipt.address)}
                  />
                  {receipt.shippingNote && (
                    <DetailRow
                      label={t("checkout.success.shippingNote")}
                      value={receipt.shippingNote}
                    />
                  )}
                </dl>
              </Card>
            )}

            <Card>
              <SectionTitle>{t("checkout.success.nextSteps")}</SectionTitle>
              <ol className="mt-4 space-y-4">
                {[1, 2, 3].map((step) => (
                  <li key={step} className="flex gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-alt font-mono text-[11px] text-ink">
                      {step}
                    </span>
                    <div>
                      <p className="text-[14px] font-medium text-ink">
                        {t(`checkout.success.step${step}Title`)}
                      </p>
                      <p className="mt-0.5 text-[13px] leading-[1.6] text-body-muted">
                        {t(`checkout.success.step${step}Body`)}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </Card>

            <Card>
              <SectionTitle>{t("checkout.success.needHelp")}</SectionTitle>
              <p className="mt-3 text-[13px] leading-[1.7] text-body-muted">
                {t("checkout.success.needHelpBody")}
              </p>
              <Link
                href={localizedPath("/visit")}
                className="mt-4 inline-block text-[13px] tracking-[0.08em] text-orange uppercase hover:text-ink"
              >
                {t("checkout.success.visitUs")}
              </Link>
            </Card>
          </div>
        </div>

        <div className="mt-10 flex flex-wrap items-center gap-6">
          <Link
            href={localizedPath("/")}
            className="inline-block rounded-full border-[1.5px] border-ink bg-ink px-[26px] py-[13px] text-center text-[13px] tracking-[0.08em] !text-white uppercase transition-opacity hover:opacity-90"
          >
            {t("checkout.success.backHome")}
          </Link>
          <Link
            href={localizedPath("/coffee")}
            className="text-[13px] tracking-[0.08em] text-orange uppercase hover:text-ink"
          >
            {t("checkout.success.browseMore")}
          </Link>
        </div>
      </div>
    </div>
  );
}

function CopyOrderNumber({ value }: { value: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard unavailable — this is a nice-to-have, ignore failures.
    }
  }

  return (
    <button
      type="button"
      onClick={copy}
      className="cursor-pointer rounded-full border border-border-strong px-2 py-[2px] text-[10px] tracking-[0.06em] text-body-muted uppercase transition-colors hover:border-ink hover:text-ink"
    >
      {copied ? t("checkout.success.copied") : t("checkout.success.copyOrder")}
    </button>
  );
}

function formatAddress(a: { street: string; ward: string; district: string; province: string }) {
  return [a.street, a.ward, a.district, a.province].filter(Boolean).join(", ");
}

function Card({ children }: { children: React.ReactNode }) {
  return <section className="rounded-2xl border border-border p-6">{children}</section>;
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <p className="font-mono text-[12px] tracking-[0.1em] text-orange-dark uppercase">
      {children}
    </p>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <span className="text-body-muted">{label}</span>
      <span>{value}</span>
    </div>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="shrink-0 text-body-muted">{label}</dt>
      <dd className="text-right">{value}</dd>
    </div>
  );
}
