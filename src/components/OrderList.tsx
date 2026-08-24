"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/use-locale";
import { useLocalizedPath } from "@/hooks/useLocalizedPath";
import { formatVnd } from "@/lib/currency";
import { OrderStatusBadge } from "@/components/OrderStatusBadge";
import { useCart } from "@/components/CartContext";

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
  const router = useRouter();
  const { addToBag, closeSidebar } = useCart();

  const [reordering, setReordering] = useState(false);
  const [reorderMessage, setReorderMessage] = useState<{
    kind: "error" | "warning";
    text: string;
  } | null>(null);

  async function handleReorder() {
    if (reordering) return;
    setReordering(true);
    setReorderMessage(null);
    try {
      const res = await fetch(`/api/account/reorder/${order.order_id}`, { method: "POST" });
      const data = (await res.json().catch(() => null)) as {
        lines?: { bean: Parameters<typeof addToBag>[0]; quantity: number; grind: Parameters<typeof addToBag>[2]; variation: Parameters<typeof addToBag>[3] }[];
        unresolved?: string[];
        error?: string;
      } | null;
      if (!res.ok) {
        setReorderMessage({ kind: "error", text: data?.error ?? t("account.reorderError") });
        setReordering(false);
        return;
      }

      if (!data?.lines || data.lines.length === 0) {
        setReorderMessage({ kind: "error", text: t("account.reorderNothing") });
        setReordering(false);
        return;
      }

      // Drop every resolved line back into the bag, then go check out.
      for (const line of data.lines) {
        addToBag(line.bean, line.quantity, line.grind, line.variation);
      }
      closeSidebar();

      if (data.unresolved && data.unresolved.length > 0) {
        setReorderMessage({ kind: "warning", text: t("account.reorderUnresolved") });
        setReordering(false);
        return;
      }

      router.push(localizedPath("/checkout"));
    } catch {
      setReorderMessage({ kind: "error", text: t("account.reorderError") });
      setReordering(false);
    }
  }

  return (
    <div className="rounded-2xl border border-border p-6 transition-colors hover:border-orange">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Link
          href={localizedPath(`/account/orders/${order.order_id}`)}
          className="hover:text-orange"
        >
          <p className="font-mono text-[12px] tracking-[0.1em] text-orange-dark uppercase">
            {t("account.orderNumber")}
          </p>
          <p className="mt-1 font-mono text-[16px] text-ink">{order.order_number}</p>
          {order.date_created && (
            <p className="mt-1 font-mono text-[12px] text-body-muted">
              {t("account.placed")} · {formatDate(order.date_created)}
            </p>
          )}
        </Link>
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
        <div className="flex items-center gap-4">
          {order.tracking_code ? (
            <span className="font-mono text-[12px] text-body-muted">
              {t("account.trackingCode")}: {order.tracking_code}
            </span>
          ) : null}
          <Link
            href={localizedPath(`/account/orders/${order.order_id}`)}
            className="text-[13px] tracking-[0.06em] text-orange uppercase hover:text-ink"
          >
            {t("account.viewOrder")} →
          </Link>
          <button
            type="button"
            onClick={handleReorder}
            disabled={reordering}
            className="rounded-full border-[1.5px] border-ink px-[18px] py-[8px] text-[12px] tracking-[0.06em] text-ink uppercase transition-colors hover:bg-ink hover:text-kraft disabled:cursor-not-allowed disabled:opacity-60"
          >
            {reordering ? t("account.reordering") : t("account.reorder")}
          </button>
        </div>
      </div>

      {reorderMessage && (
        <p
          className={`mt-4 text-[12px] leading-[1.6] ${
            reorderMessage.kind === "error" ? "text-orange-dark" : "text-body-muted"
          }`}
        >
          {reorderMessage.text}
        </p>
      )}
    </div>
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
