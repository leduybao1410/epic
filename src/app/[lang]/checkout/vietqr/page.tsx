"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { useCart } from "@/components/CartContext";
import { useI18n } from "@/i18n/use-locale";
import { useLocalizedPath } from "@/hooks/useLocalizedPath";
import { formatVnd } from "@/lib/currency";

type StashedQr = {
  qrImage: string;
  subtotal: number;
  shippingFee: number;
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

export default function VietQrCheckoutPage() {
  return (
    <Suspense fallback={null}>
      <VietQrCheckoutContent />
    </Suspense>
  );
}

function VietQrCheckoutContent() {
  const params = useSearchParams();
  const router = useRouter();
  const { clear } = useCart();
  const { t } = useI18n();
  const localizedPath = useLocalizedPath();
  const clearedRef = useRef(false);

  const orderId = params.get("orderId") ?? "";
  const [stashed, setStashed] = useState<StashedQr | null>(null);
  const [status, setStatus] = useState<StatusResponse>({ status: "pending" });
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);

  useEffect(() => {
    if (!orderId) return;
    const raw = sessionStorage.getItem(`vietqr:${orderId}`);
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
        const res = await fetch(`/api/vietqr/status?orderId=${encodeURIComponent(orderId)}`, {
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
  // nothing was placed yet while this page was just showing a QR.
  useEffect(() => {
    if (status.status === "paid" && !clearedRef.current) {
      clearedRef.current = true;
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

  const expired = status.status === "expired" || secondsLeft === 0;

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
        {t("checkout.vietqr.title")}
      </h1>

      {status.status === "failed" ? (
        <div className="max-w-[420px] space-y-4">
          <p className="text-[15px] text-orange-dark">{t("checkout.vietqr.failed")}</p>
          <Link
            href={localizedPath("/checkout")}
            className="inline-block text-[13px] tracking-[0.08em] text-orange uppercase hover:text-ink"
          >
            {t("checkout.vietqr.tryAgain")}
          </Link>
        </div>
      ) : expired ? (
        <div className="max-w-[420px] space-y-4">
          <p className="text-[15px] text-orange-dark">{t("checkout.vietqr.expired")}</p>
          <Link
            href={localizedPath("/checkout")}
            className="inline-block border-[1.5px] border-ink bg-ink px-[26px] py-[13px] text-center text-[13px] tracking-[0.08em] text-kraft uppercase transition-opacity hover:opacity-90"
          >
            {t("checkout.vietqr.tryAgain")}
          </Link>
        </div>
      ) : !stashed ? (
        <div className="max-w-[420px] space-y-4">
          <p className="text-[15px] text-body-muted">{t("checkout.vietqr.sessionLost")}</p>
          <Link
            href={localizedPath("/checkout")}
            className="inline-block text-[13px] tracking-[0.08em] text-orange uppercase hover:text-ink"
          >
            {t("checkout.vietqr.tryAgain")}
          </Link>
        </div>
      ) : (
        <div className="max-w-[420px] space-y-6">
          <p className="text-[15px] text-body-muted">{t("checkout.vietqr.instructions")}</p>

          <div className="border border-border p-6 text-center">
            {stashed.qrImage && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={stashed.qrImage}
                alt={t("checkout.vietqr.title")}
                className="mx-auto h-[260px] w-[260px] object-contain"
              />
            )}
            <p className="mt-4 font-mono text-[20px]">{formatVnd(stashed.total)}</p>
            {secondsLeft !== null && (
              <p className="mt-2 text-[12px] text-body-muted">
                {t("checkout.vietqr.expiresIn")} {Math.floor(secondsLeft / 60)}:
                {String(secondsLeft % 60).padStart(2, "0")}
              </p>
            )}
          </div>

          <p className="flex items-center justify-center gap-2 text-[13px] text-body-muted">
            <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-orange" />
            {t("checkout.vietqr.waiting")}
          </p>
        </div>
      )}
    </div>
  );
}
