"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useI18n } from "@/i18n/use-locale";
import { useLocalizedPath } from "@/hooks/useLocalizedPath";
import { formatVnd } from "@/lib/currency";
import { OrderStatusBadge } from "@/components/OrderStatusBadge";
import { ReorderButton } from "@/components/ReorderButton";
import { formatDate } from "@/components/OrderList";

type OrderDetail = {
  order_id: number;
  order_number: string;
  status: string;
  date_created: string | null;
  is_paid: boolean;
  payment_method_title: string;
  cod_amount: number;
  tracking_code: string | null;
  tracking_url: string | null;
  expected_delivery: string | null;
  total: number;
  currency: string;
  line_items: { name: string; quantity: number; total: string; meta: { key: string; value: string }[] }[];
  subtotal: number;
  shipping_total: number;
  vat_rate?: number | null;
  vat_base?: number | null;
  vat_amount?: number | null;
  discount_total: number;
  shipping_method_title: string;
  customer_note: string;
  billing: Record<string, string>;
  shipping: Record<string, string>;
};

type DetailState =
  | { status: "loading" }
  | { status: "ready"; detail: OrderDetail }
  | { status: "not-found" }
  | { status: "error" };

export function OrderDetailView({ orderId }: { orderId: number }) {
  const { t } = useI18n();
  const [state, setState] = useState<DetailState>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/account/orders/${orderId}`, { cache: "no-store" })
      .then(async (res) => {
        if (cancelled) return;
        if (res.status === 404) {
          setState({ status: "not-found" });
          return;
        }
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          setState({ status: "error" });
          return;
        }
        setState({ status: "ready", detail: data as OrderDetail });
      })
      .catch(() => {
        if (!cancelled) setState({ status: "error" });
      });
    return () => {
      cancelled = true;
    };
  }, [orderId]);

  if (state.status === "loading") {
    return (
      <div className="rounded-2xl border border-border p-8 text-center text-[13px] text-body-muted">
        {t("track.searching")}
      </div>
    );
  }

  if (state.status === "not-found") {
    return (
      <div className="rounded-2xl border border-border p-8 text-center">
        <p className="font-display text-[22px] text-ink">{t("account.noDetail")}</p>
      </div>
    );
  }

  if (state.status === "error") {
    return (
      <div className="rounded-2xl border border-border p-8 text-center text-[13px] text-body-muted">
        {t("account.loadError")}
      </div>
    );
  }

  return <DetailCard detail={state.detail} />;
}

function DetailCard({ detail }: { detail: OrderDetail }) {
  const { t } = useI18n();
  const localizedPath = useLocalizedPath();

  const metaLabels: Record<string, string> = {
    "Phân loại": t("productDetail.grindLabel"),
    "Kiểu rang": t("productDetail.roastingLabel"),
    "Trọng lượng": t("productDetail.packLabel"),
    "Quy cách gói": t("account.customBlendPackage"),
    "Tỷ lệ pha": t("account.customBlendRecipe"),
  };

  return (
    <div className="space-y-6">
      <Link
        href={localizedPath("/account")}
        className="inline-block text-[13px] tracking-[0.08em] text-orange uppercase hover:text-ink"
      >
        ← {t("account.backDashboard")}
      </Link>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="font-mono text-[12px] tracking-[0.1em] text-orange-dark uppercase">
            {t("account.orderNumber")}
          </p>
          <p className="mt-1 font-mono text-[20px] text-ink">{detail.order_number}</p>
          {detail.date_created && (
            <p className="mt-1 font-mono text-[12px] text-body-muted">
              {t("account.placed")} · {formatDate(detail.date_created)}
            </p>
          )}
        </div>
        <div className="flex flex-col items-end gap-3">
          <div className="flex items-center gap-3">
            {!detail.is_paid && detail.cod_amount > 0 && (
              <div className="rounded-full border border-orange px-4 py-2 text-right">
                <p className="font-mono text-[10px] tracking-[0.08em] text-body-muted uppercase">
                  {t("account.codDue")}
                </p>
                <p className="font-mono text-[14px] text-ink">{formatVnd(detail.cod_amount)}</p>
              </div>
            )}
            <OrderStatusBadge status={detail.status} />
          </div>
          <ReorderButton orderId={detail.order_id} />
        </div>
      </div>

      <div className="rounded-2xl border border-border p-6">
        <p className="font-mono text-[12px] tracking-[0.1em] text-orange-dark uppercase">
          {t("account.items")}
        </p>
        <ul className="mt-4 divide-y divide-border">
          {detail.line_items.map((item, i) => (
            <li key={i} className="flex flex-wrap items-start justify-between gap-3 py-3">
              <div>
                <p className="text-[14px] text-ink">{item.name}</p>
                <p className="mt-1 font-mono text-[12px] text-body-muted">
                  × {item.quantity}
                  {item.meta.map((m) => (
                    <span key={m.key} className="ml-2">
                      · {metaLabels[m.key] ?? m.key}: {m.value}
                    </span>
                  ))}
                </p>
              </div>
              <p className="font-mono text-[14px] text-ink">{formatVnd(Number(item.total))}</p>
            </li>
          ))}
        </ul>
        <div className="mt-4 space-y-1 border-t border-border pt-4 text-[13px]">
          <div className="flex justify-between">
            <span className="text-body-muted">{t("account.subtotal")}</span>
            <span className="font-mono text-ink">{formatVnd(detail.subtotal)}</span>
          </div>
          {detail.discount_total > 0 && (
            <div className="flex justify-between">
              <span className="text-body-muted">{t("account.discount")}</span>
              <span className="font-mono text-ink">−{formatVnd(detail.discount_total)}</span>
            </div>
          )}
          <div className="flex justify-between">
            <span className="text-body-muted">{t("account.shipping")}</span>
            <span className="font-mono text-ink">{formatVnd(detail.shipping_total)}</span>
          </div>
          {detail.vat_base != null && <div className="flex justify-between"><span className="text-body-muted">{t("checkout.vatBase", "VAT base")}</span><span className="font-mono text-ink">{formatVnd(detail.vat_base)}</span></div>}
          {detail.vat_amount != null && <div className="flex justify-between"><span className="text-body-muted">VAT ({detail.vat_rate ?? 8}%)</span><span className="font-mono text-ink">{formatVnd(detail.vat_amount)}</span></div>}
          <div className="flex justify-between border-t border-border pt-2">
            <span className="text-ink">{t("account.total")}</span>
            <span className="font-mono text-ink">{formatVnd(detail.total)}</span>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-border p-6">
        <p className="font-mono text-[12px] tracking-[0.1em] text-orange-dark uppercase">
          {t("account.trackingCode")}
        </p>
        {detail.tracking_code ? (
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap items-center gap-4">
              <span className="font-mono text-[18px] tracking-[0.06em] text-ink">
                {detail.tracking_code}
              </span>
              {detail.tracking_url && (
                <a
                  href={detail.tracking_url}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-full border-[1.5px] border-ink px-[18px] py-[8px] text-[12px] tracking-[0.06em] text-ink uppercase transition-colors hover:bg-ink hover:text-kraft"
                >
                  {t("track.tracking")}
                </a>
              )}
            </div>
            {detail.expected_delivery && (
              <p className="text-[13px] text-body-muted">
                {t("account.eta")}: <span className="text-ink">{detail.expected_delivery}</span>
              </p>
            )}
          </div>
        ) : (
          <p className="mt-4 text-[13px] leading-[1.6] text-body-muted">{t("account.notShipped")}</p>
        )}
      </div>

      <div className="rounded-2xl border border-border p-6">
        <p className="font-mono text-[12px] tracking-[0.1em] text-orange-dark uppercase">
          {t("account.paymentMethod")}
        </p>
        <p className="mt-2 text-[14px] text-ink">{detail.payment_method_title}</p>
        <div className="mt-4 grid gap-6 sm:grid-cols-2">
          <AddressBlock title={t("account.billingAddress")} address={detail.billing} />
          <AddressBlock title={t("account.shippingAddress")} address={detail.shipping} />
        </div>
      </div>

      {detail.customer_note && (
        <div className="rounded-2xl border border-border p-6">
          <p className="font-mono text-[12px] tracking-[0.1em] text-orange-dark uppercase">
            {t("account.customerNote")}
          </p>
          <p className="mt-2 text-[14px] leading-[1.7] text-ink">{detail.customer_note}</p>
        </div>
      )}
    </div>
  );
}

function AddressBlock({ title, address }: { title: string; address: Record<string, string> }) {
  const lines = [
    address.first_name,
    address.address_1,
    address.address_2,
    address.city,
    address.state,
    address.phone,
    address.email,
  ].filter(Boolean);

  return (
    <div>
      <p className="text-[13px] tracking-[0.06em] text-body-muted uppercase">{title}</p>
      <div className="mt-2 space-y-0.5 text-[14px] leading-[1.6] text-ink">
        {lines.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
    </div>
  );
}
