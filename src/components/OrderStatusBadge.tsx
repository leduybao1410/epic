"use client";

import { useI18n } from "@/i18n/use-locale";

/** Localized label + dot color for a WooCommerce order status slug. */
export function OrderStatusBadge({ status }: { status: string }) {
  const { t } = useI18n();
  const label = statusLabel(t, status);
  const dot = dotClass(status);

  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-border px-3 py-1 text-[12px] tracking-[0.06em] text-ink uppercase">
      <span aria-hidden="true" className={`h-2 w-2 rounded-full ${dot}`} />
      {label}
    </span>
  );
}

export function statusLabel(t: (k: string, fallback?: string) => string, status: string): string {
  switch (status) {
    case "pending":
      return t("account.statusLabel.pending");
    case "processing":
      return t("account.statusLabel.processing");
    case "on-hold":
      return t("account.statusLabel.on-hold");
    case "completed":
      return t("account.statusLabel.completed");
    case "cancelled":
      return t("account.statusLabel.cancelled");
    case "refunded":
      return t("account.statusLabel.refunded");
    case "failed":
      return t("account.statusLabel.failed");
    default:
      return status;
  }
}

function dotClass(status: string): string {
  switch (status) {
    case "completed":
      return "bg-emerald-600";
    case "processing":
      return "bg-orange";
    case "on-hold":
    case "pending":
      return "bg-amber-500";
    case "cancelled":
    case "failed":
    case "refunded":
      return "bg-muted";
    default:
      return "bg-muted";
  }
}
