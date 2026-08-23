"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { useCart } from "@/components/CartContext";
import { useI18n } from "@/i18n/use-locale";
import { useLocalizedPath } from "@/hooks/useLocalizedPath";
import { formatVnd } from "@/lib/currency";
import {
  buildReceiptItems,
  loadOrderSnapshot,
  saveOrderReceipt,
} from "@/lib/orderReceipt";

type StashedCheckout = {
  form: { action: string; fields: Record<string, string> };
  subtotal: number;
  shippingFee: number;
  discountAmount?: number;
  couponCodes?: string[];
  total: number;
  expiresInSeconds: number;
  createdAt: number;
};

type StatusResponse =
  | { status: "pending" }
  | { status: "expired" }
  | { status: "failed"; reason: string }
  | {
    status: "paid";
    orderNumber: string;
    trackingCode: string | null;
    eta: string | null;
    total: number;
    warning?: string;
  };

export default function SepayCheckoutPage() {
  return (
    <Suspense fallback={null}>
      <SepayCheckoutContent />
    </Suspense>
  );
}

function SepayCheckoutContent() {
  const params = useSearchParams();
  const router = useRouter();
  const { items, clear } = useCart();
  const { t } = useI18n();
  const localizedPath = useLocalizedPath();
  const clearedRef = useRef(false);
  const submittedRef = useRef(false);

  const orderId = params.get("orderId") ?? "";
  // Where SePay sent the browser back: "success" | "error" | "cancel", or
  // null on a fresh page that hasn't left for the gateway yet. Never trusted
  // for order confirmation — only decides what to show while we poll the IPN.
  const returnStatus = params.get("status");

  const [stashed, setStashed] = useState<StashedCheckout | null>(null);
  const [status, setStatus] = useState<StatusResponse>({ status: "pending" });
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [testPaymentState, setTestPaymentState] = useState<
    { kind: "idle" } | { kind: "sending" } | { kind: "error"; message: string }
  >({ kind: "idle" });

  /** POSTs the signed gateway form to SePay's hosted checkout page. */
  function submitToGateway() {
    if (!stashed || submittedRef.current) return;
    submittedRef.current = true;
    const form = document.createElement("form");
    form.method = "POST";
    form.action = stashed.form.action;
    form.style.display = "none";
    for (const [name, value] of Object.entries(stashed.form.fields)) {
      const input = document.createElement("input");
      input.type = "hidden";
      input.name = name;
      input.value = value;
      form.appendChild(input);
    }
    document.body.appendChild(form);
    form.submit();
  }

  async function triggerTestPayment() {
    if (!orderId) return;
    setTestPaymentState({ kind: "sending" });
    try {
      const res = await fetch("/api/sepay/test-payment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, amount: stashed?.total }),
      });
      const data = await res.json();
      if (!res.ok) {
        setTestPaymentState({ kind: "error", message: data?.error ?? "Test IPN call failed" });
        return;
      }
      setTestPaymentState({ kind: "idle" });
    } catch {
      setTestPaymentState({ kind: "error", message: "Could not reach the test-payment endpoint" });
    }
  }

  useEffect(() => {
    if (!orderId) return;
    const raw = sessionStorage.getItem(`sepay:${orderId}`);
    if (raw) {
      try {
        // Reading the checkout stash back out of sessionStorage on mount is
        // "syncing with an external system" (the browser storage), which is
        // exactly what effects are for — the same pattern the main checkout
        // page uses for its turnstile/fee state.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setStashed(JSON.parse(raw));
      } catch {
        setStashed(null);
      }
    }
  }, [orderId]);

  // Countdown, purely client-side display — the server's TTL on the pending
  // record is the real source of truth for whether the payment still works.
  useEffect(() => {
    if (!stashed) return;
    const deadline = stashed.createdAt + stashed.expiresInSeconds * 1000;
    const tick = () => setSecondsLeft(Math.max(0, Math.round((deadline - Date.now()) / 1000)));
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [stashed]);

  // Poll for the webhook (IPN) having done its job. Stops once we leave
  // "pending". Runs whether the customer is on the "pay" screen, mid-payment
  // on SePay's page, or back with a return_status — the IPN is the only
  // truth, so a payment confirmed in any of those states wins.
  useEffect(() => {
    if (!orderId || status.status !== "pending") return;
    let cancelled = false;

    const poll = async () => {
      try {
        const res = await fetch(`/api/sepay/status?orderId=${encodeURIComponent(orderId)}`, {
          cache: "no-store",
        });
        const data: StatusResponse = await res.json();
        if (!cancelled) setStatus(data);
      } catch {
        // Transient network hiccup — the next tick tries again.
      }
    };

    poll();
    const interval = setInterval(poll, 3000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [orderId, status.status]);

  // Only clear the cart once payment is actually confirmed — unlike COD,
  // nothing was placed yet while the customer was on SePay's page. This is
  // also where the order receipt is stashed for the success page: the order
  // number only exists now (the webhook created the WooCommerce order), so
  // this merges the checkout-time snapshot (customer, address, items) with
  // the server-confirmed totals.
  useEffect(() => {
    if (status.status === "paid" && !clearedRef.current) {
      clearedRef.current = true;
      const snapshot = loadOrderSnapshot(orderId);
      saveOrderReceipt({
        orderNumber: status.orderNumber,
        trackingCode: status.trackingCode,
        eta: status.eta,
        subtotal: stashed?.subtotal ?? 0,
        shippingFee: stashed?.shippingFee ?? 0,
        discountAmount: stashed?.discountAmount ?? 0,
        total: status.total ?? stashed?.total ?? 0,
        couponCodes: stashed?.couponCodes ?? [],
        paymentMethod: "sepay",
        customer: snapshot?.customer ?? { name: "", phone: "" },
        address: snapshot?.address ?? { street: "", ward: "", district: "", province: "" },
        items:
          snapshot && snapshot.items.length > 0 ? snapshot.items : buildReceiptItems(items),
        warning: status.warning ? true : undefined,
      });
      clear();
      const p = new URLSearchParams({
        order: status.orderNumber,
        tracking: status.trackingCode ?? "",
        eta: status.eta ?? "",
        total: String(status.total ?? 0),
      });
      if (status.warning) p.set("warning", "1");
      router.replace(`${localizedPath("/checkout/success")}?${p.toString()}`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  // Server truth only — a client clock reaching zero doesn't mean the
  // pending record actually expired (the poll above keeps running and will
  // pick up a "paid" result that lands right around the deadline; trusting
  // the local timer here would flash a false "expired" for a payment that
  // actually succeeded).
  const expired = status.status === "expired";

  if (!orderId) {
    return (
      <div className="px-14 pt-[76px] pb-24">
        <Link
          href={localizedPath("/checkout")}
          className="text-[13px] tracking-[0.08em] text-orange uppercase hover:text-ink"
        >
          {t("checkout.success.backHome")}
        </Link>
      </div>
    );
  }

  return (
    <div className="px-14 pt-[76px] pb-24">
      <h1 className="mb-3 font-display text-[52px] leading-[1.02] font-normal">
        {t("checkout.sepay.title")}
      </h1>

      {status.status === "failed" ? (
        <div className="max-w-[420px] space-y-4">
          <p className="text-[15px] text-orange-dark">{t("checkout.sepay.failed")}</p>
          <Link
            href={localizedPath("/checkout")}
            className="inline-block text-[13px] tracking-[0.08em] text-orange uppercase hover:text-ink"
          >
            {t("checkout.sepay.tryAgain")}
          </Link>
        </div>
      ) : expired ? (
        <div className="max-w-[420px] space-y-4">
          <p className="text-[15px] text-orange-dark">{t("checkout.sepay.expired")}</p>
          <Link
            href={localizedPath("/checkout")}
            className="inline-block rounded-full border-[1.5px] border-ink bg-ink px-[26px] py-[13px] text-center text-[13px] tracking-[0.08em] text-kraft uppercase transition-opacity hover:opacity-90"
          >
            {t("checkout.sepay.tryAgain")}
          </Link>
        </div>
      ) : returnStatus === "cancel" ? (
        <div className="max-w-[420px] space-y-4">
          <p className="text-[15px] text-body-muted">{t("checkout.sepay.cancelled")}</p>
          <p className="text-[13px] text-body-muted">{t("checkout.sepay.cancelledBody")}</p>
          <Link
            href={localizedPath("/checkout")}
            className="inline-block rounded-full border-[1.5px] border-ink bg-ink px-[26px] py-[13px] text-center text-[13px] tracking-[0.08em] text-kraft uppercase transition-opacity hover:opacity-90"
          >
            {t("checkout.sepay.tryAgain")}
          </Link>
        </div>
      ) : returnStatus === "error" ? (
        <div className="max-w-[420px] space-y-4">
          <p className="text-[15px] text-orange-dark">{t("checkout.sepay.failed")}</p>
          <p className="text-[13px] text-body-muted">{t("checkout.sepay.confirmingNote")}</p>
          <Link
            href={localizedPath("/checkout")}
            className="inline-block text-[13px] tracking-[0.08em] text-orange uppercase hover:text-ink"
          >
            {t("checkout.sepay.tryAgain")}
          </Link>
        </div>
      ) : returnStatus === "success" || !stashed ? (
        // Back from SePay (success) — show "confirming" while the poll waits
        // for the IPN. Also covers a paid-but-stash-lost return, where the
        // poll is the only thing that can still surface the result.
        <div className="max-w-[420px] space-y-6">
          {returnStatus === "success" ? (
            <p className="flex items-center justify-center gap-2 text-[15px] text-body-muted">
              <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-orange" />
              {t("checkout.sepay.confirming")}
            </p>
          ) : (
            <div className="max-w-[420px] space-y-4">
              <p className="text-[15px] text-body-muted">{t("checkout.sepay.sessionLost")}</p>
              <Link
                href={localizedPath("/checkout")}
                className="inline-block text-[13px] tracking-[0.08em] text-orange uppercase hover:text-ink"
              >
                {t("checkout.sepay.tryAgain")}
              </Link>
            </div>
          )}
          {secondsLeft !== null && (
            <p className="text-[12px] text-body-muted">
              {t("checkout.sepay.expiresIn")} {Math.floor(secondsLeft / 60)}:
              {String(secondsLeft % 60).padStart(2, "0")}
            </p>
          )}
        </div>
      ) : (
        <div className="max-w-[420px] space-y-6">
          <div className="rounded-2xl border border-border p-6 text-center">
            <p className="font-mono text-[20px]">{formatVnd(stashed.total)}</p>
            {secondsLeft !== null && (
              <p className="mt-2 text-[12px] text-body-muted">
                {t("checkout.sepay.expiresIn")} {Math.floor(secondsLeft / 60)}:
                {String(secondsLeft % 60).padStart(2, "0")}
              </p>
            )}
          </div>

          <div className="space-y-2 text-[13px]">
            <div className="flex justify-between gap-4">
              <span className="text-body-muted">{t("checkout.subtotal")}</span>
              <span>{formatVnd(stashed.subtotal)}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-body-muted">{t("checkout.shippingFee")}</span>
              <span>
                {stashed.shippingFee === 0 ? t("checkout.freeShipping") : formatVnd(stashed.shippingFee)}
              </span>
            </div>
            {stashed.discountAmount ? (
              <div className="flex justify-between gap-4">
                <span className="text-body-muted">{t("checkout.discount")}</span>
                <span>{`−${formatVnd(stashed.discountAmount)}`}</span>
              </div>
            ) : null}
          </div>

          <p className="text-[15px] text-body-muted">{t("checkout.sepay.payInstructions")}</p>

          <button
            type="button"
            onClick={submitToGateway}
            className="inline-block w-full cursor-pointer rounded-full border-[1.5px] border-ink bg-ink px-[26px] py-[13px] text-center text-[13px] tracking-[0.08em] text-kraft uppercase transition-opacity hover:opacity-90"
          >
            {t("checkout.sepay.continueToPayment")}
          </button>

          {!Boolean(process.env.IS_PRODUCTION) && (
            <div className="space-y-2 rounded-2xl border border-dashed border-border p-4 text-center">
              <p className="text-[11px] tracking-[0.08em] text-body-muted uppercase">
                Dev only — local SePay IPN simulation
              </p>
              <button
                type="button"
                onClick={triggerTestPayment}
                disabled={testPaymentState.kind === "sending"}
                className="inline-block rounded-full border-[1.5px] border-ink bg-ink px-[20px] py-[10px] text-[13px] tracking-[0.08em] text-kraft uppercase transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {testPaymentState.kind === "sending" ? "Sending…" : "Test payment →"}
              </button>
              {testPaymentState.kind === "error" && (
                <p className="text-[12px] text-orange-dark">{testPaymentState.message}</p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
