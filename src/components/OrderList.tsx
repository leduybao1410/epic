"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useI18n } from "@/i18n/use-locale";
import { useLocalizedPath } from "@/hooks/useLocalizedPath";
import { formatVnd } from "@/lib/currency";
import { OrderStatusBadge } from "@/components/OrderStatusBadge";

type OrderSummary = {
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
};

type ListState =
  | { status: "loading" }
  | { status: "ready"; orders: OrderSummary[] }
  | { status: "error" };

export function OrderList() {
  const { t } = useI18n();
  const localizedPath = useLocalizedPath();
  const [state, setState] = useState<ListState>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    fetch("/api/account/orders", { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (cancelled) return;
        if (!res.ok) {
          setState({ status: "error" });
          return;
        }
        setState({ status: "ready", orders: (data?.orders ?? []) as OrderSummary[] });
      })
      .catch(() => {
        if (!cancelled) setState({ status: "error" });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (state.status === "loading") {
    return (
      <div className="rounded-2xl border border-border p-8 text-center text-[13px] text-body-muted">
        {t("track.searching")}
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

  if (state.orders.length === 0) {
    return (
      <div className="rounded-2xl border border-border p-8 text-center">
        <p className="font-display text-[22px] text-ink">{t("account.noOrders")}</p>
        <p className="mt-2 text-[13px] leading-[1.7] text-body-muted">{t("account.noOrdersBody")}</p>
        <Link
          href={localizedPath("/account/claim")}
          className="mt-5 inline-block rounded-full border-[1.5px] border-ink px-[22px] py-[10px] text-[13px] tracking-[0.08em] text-ink uppercase transition-colors hover:bg-ink hover:text-kraft"
        >
          {t("account.claim")}
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {state.orders.map((order) => (
        <OrderCard key={order.order_id} order={order} />
      ))}
    </div>
  );
}

function OrderCard({ order }: { order: OrderSummary }) {
  const { t } = useI18n();
  const localizedPath = useLocalizedPath();

  return (
    <Link
      href={localizedPath(`/account/orders/${order.order_id}`)}
      className="block rounded-2xl border border-border p-6 transition-colors hover:border-orange"
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="font-mono text-[12px] tracking-[0.1em] text-orange-dark uppercase">
            {t("account.orderNumber")}
          </p>
          <p className="mt-1 font-mono text-[16px] text-ink">{order.order_number}</p>
          {order.date_created && (
            <p className="mt-1 font-mono text-[12px] text-body-muted">
              {t("account.placed")} · {formatDate(order.date_created)}
            </p>
          )}
        </div>
        <div className="flex items-center gap-3">
          {!order.is_paid && order.cod_amount > 0 && (
            <div className="rounded-full border border-orange px-4 py-2 text-right">
              <p className="font-mono text-[10px] tracking-[0.08em] text-body-muted uppercase">
                {t("account.codDue")}
              </p>
              <p className="font-mono text-[14px] text-ink">{formatVnd(order.cod_amount)}</p>
            </div>
          )}
          <OrderStatusBadge status={order.status} />
        </div>
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
        <p className="font-mono text-[12px] text-body-muted">
          {t("account.total")}: <span className="text-ink">{formatVnd(order.total)}</span>
        </p>
        {order.tracking_code ? (
          <span className="font-mono text-[12px] text-body-muted">
            {t("account.trackingCode")}: {order.tracking_code}
          </span>
        ) : null}
        <span className="text-[13px] tracking-[0.06em] text-orange uppercase">
          {t("account.viewOrder")} →
        </span>
      </div>
    </Link>
  );
}

export function formatDate(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}
