"use client";

import { Suspense, useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { useCart } from "@/components/CartContext";
import { useI18n } from "@/i18n/use-locale";
import { useLocalizedPath } from "@/hooks/useLocalizedPath";
import { formatVnd } from "@/lib/currency";

export default function CheckoutSuccessPage() {
  return (
    <Suspense fallback={null}>
      <CheckoutSuccessContent />
    </Suspense>
  );
}

function CheckoutSuccessContent() {
  const params = useSearchParams();
  const { clear } = useCart();
  const { t } = useI18n();
  const localizedPath = useLocalizedPath();
  const clearedRef = useRef(false);

  const orderNumber = params.get("order") ?? "";
  const trackingCode = params.get("tracking") ?? "";
  const eta = params.get("eta") ?? "";
  const total = Number(params.get("total") ?? 0);
  const hasWarning = params.get("warning") === "1";

  // The order was already placed server-side by the time this page loads —
  // the bag's job is done, so clear it once.
  useEffect(() => {
    if (!clearedRef.current) {
      clearedRef.current = true;
      clear();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!orderNumber) {
    return (
      <div className="px-14 pt-[76px] pb-24">
        <Link
          href={localizedPath("/")}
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
        {t("checkout.success.title")}
      </h1>
      <p className="mb-8 max-w-[520px] text-[15px] text-body-muted">
        {t("checkout.success.body")}
      </p>

      <div className="max-w-[420px] space-y-3 rounded-2xl border border-border p-6 font-mono text-[14px]">
        <Row label={t("checkout.success.orderNumber")} value={orderNumber} />
        {trackingCode && <Row label={t("checkout.success.tracking")} value={trackingCode} />}
        {eta && <Row label={t("checkout.success.eta")} value={eta} />}
        <Row label={t("checkout.total")} value={formatVnd(total)} />
      </div>

      {hasWarning && (
        <p className="mt-6 max-w-[420px] text-[13px] text-orange-dark">
          {t("checkout.success.manualFollowUp")}
        </p>
      )}

      <Link
        href={localizedPath("/")}
        className="mt-8 inline-block text-[13px] tracking-[0.08em] text-orange uppercase hover:text-ink"
      >
        {t("checkout.success.backHome")}
      </Link>
    </div>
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
