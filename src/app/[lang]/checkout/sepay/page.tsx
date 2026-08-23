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

type StashedQr = {
  qrImage: string;
  bankCode: string;
  bankAccount: string;
  accountName: string;
  transferMessage: string;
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

  const orderId = params.get("orderId") ?? "";
  const [stashed, setStashed] = useState<StashedQr | null>(null);
  const [status, setStatus] = useState<StatusResponse>({ status: "pending" });
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [testPaymentState, setTestPaymentState] = useState<
    { kind: "idle" } | { kind: "sending" } | { kind: "error"; message: string }
  >({ kind: "idle" });

  async function triggerTestPayment() {
    if (!stashed) return;
    setTestPaymentState({ kind: "sending" });
    try {
      const res = await fetch("/api/sepay/test-payment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, amount: stashed.total }),
      });
      const data = await res.json();
      if (!res.ok) {
        setTestPaymentState({ kind: "error", message: data?.error ?? "Test webhook call failed" });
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
        setStashed(JSON.parse(raw));
      } catch {
        setStashed(null);
      }
    }
  }, [orderId]);

  // Countdown, purely client-side display — the server's TTL on the pending
  // record is the real source of truth for whether the QR still works.
  useEffect(() => {
    if (!stashed) return;
    const deadline = stashed.createdAt + stashed.expiresInSeconds * 1000;
    const tick = () => setSecondsLeft(Math.max(0, Math.round((deadline - Date.now()) / 1000)));
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [stashed]);

  // Poll for the webhook having done its job. Stops once we leave "pending".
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId, status.status]);

  // Only clear the cart once payment is actually confirmed — unlike COD,
  // nothing was placed yet while this page was just showing a QR. This is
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
      ) : !stashed ? (
        <div className="max-w-[420px] space-y-4">
          <p className="text-[15px] text-body-muted">{t("checkout.sepay.sessionLost")}</p>
          <Link
            href={localizedPath("/checkout")}
            className="inline-block text-[13px] tracking-[0.08em] text-orange uppercase hover:text-ink"
          >
            {t("checkout.sepay.tryAgain")}
          </Link>
        </div>
      ) : (
        <div className="max-w-[420px] space-y-6">
          <p className="text-[15px] text-body-muted">{t("checkout.sepay.instructions")}</p>

          <div className="rounded-2xl border border-border p-6 text-center">
            {stashed.qrImage && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={stashed.qrImage}
                alt={t("checkout.sepay.title")}
                className="mx-auto h-[260px] w-[260px] object-contain"
              />
            )}
            <p className="mt-4 font-mono text-[20px]">{formatVnd(stashed.total)}</p>
            {secondsLeft !== null && (
              <p className="mt-2 text-[12px] text-body-muted">
                {t("checkout.sepay.expiresIn")} {Math.floor(secondsLeft / 60)}:
                {String(secondsLeft % 60).padStart(2, "0")}
              </p>
            )}
          </div>

          {stashed.bankAccount && (
            <div className="space-y-2 text-[13px]">
              <p className="tracking-[0.08em] text-body-muted uppercase">
                {t("checkout.sepay.manualTitle")}
              </p>
              <dl className="space-y-1">
                <div className="flex justify-between gap-4">
                  <dt className="text-body-muted">{t("checkout.sepay.bank")}</dt>
                  <dd>{stashed.bankCode}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-body-muted">{t("checkout.sepay.accountNumber")}</dt>
                  <dd className="font-mono">{stashed.bankAccount}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-body-muted">{t("checkout.sepay.accountName")}</dt>
                  <dd>{stashed.accountName}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-body-muted">{t("checkout.sepay.transferMessage")}</dt>
                  <dd className="font-mono">{stashed.transferMessage}</dd>
                </div>
              </dl>
            </div>
          )}

          <p className="flex items-center justify-center gap-2 text-[13px] text-body-muted">
            <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-orange" />
            {t("checkout.sepay.waiting")}
          </p>

          {Boolean(process.env.IS_PRODUCTION) && (
            <div className="space-y-2 rounded-2xl border border-dashed border-border p-4 text-center">
              <p className="text-[11px] tracking-[0.08em] text-body-muted uppercase">
                Dev only — local SePay webhook simulation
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
