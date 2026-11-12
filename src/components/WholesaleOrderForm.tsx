"use client";

/**
 * The wholesale ordering page's interactive half: a simple order form (product
 * rows with a quantity stepper + a note field + submit) and the customer's
 * wholesale order history below it. Deliberately NOT a cart/checkout — no
 * payment, no shipping; submitting creates the plugin's wholesale-order record
 * and the seller handles the rest.
 *
 * Submission POSTs to /api/account/wholesale/orders (which revalidates the
 * whitelist and recomputes prices server-side), then triggers a router.refresh()
 * so the server component re-renders with the updated order history.
 */
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useI18n } from "@/i18n/use-locale";
import { useLocalizedPath } from "@/hooks/useLocalizedPath";
import { formatVnd } from "@/lib/currency";
import type { WholesaleLevel, WholesaleOrder, WholesaleProduct } from "@/lib/wholesaleOrders";

type SubmitState = "idle" | "submitting" | "success" | "error";

export function WholesaleOrderForm({
  products,
  initialOrders,
  level,
  catalogBlocked = false,
  isVip = false,
}: {
  products: WholesaleProduct[];
  initialOrders: WholesaleOrder[];
  /** The pricing level these prices were computed for (undefined when the catalog is blocked). */
  level?: WholesaleLevel;
  /** True when this render is only meant to show order history (e.g. access was revoked). */
  catalogBlocked?: boolean;
  /** True for VIP customers — prices are hidden everywhere and set by the seller later. */
  isVip?: boolean;
}) {
  const { t } = useI18n();
  const router = useRouter();

  const [quantities, setQuantities] = useState<Record<number, number>>({});
  const [note, setNote] = useState("");
  const [state, setState] = useState<SubmitState>("idle");
  const [showEmpty, setShowEmpty] = useState(false);
  const [orders, setOrders] = useState<WholesaleOrder[]>(initialOrders);

  const qtyOf = (id: number) => quantities[id] ?? 0;

  const selected = useMemo(
    () =>
      products
        .filter((p) => qtyOf(p.id) > 0)
        .map((p) => ({ product: p, quantity: qtyOf(p.id) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [quantities, products],
  );

  const total = useMemo(
    () => selected.reduce((sum, { product, quantity }) => sum + (product.wholesale_price ?? 0) * quantity, 0),
    [selected],
  );

  function setQty(id: number, next: number) {
    const clamped = Math.min(999, Math.max(0, Math.round(next)));
    setQuantities((prev) => {
      if (clamped === 0) {
        const copy = { ...prev };
        delete copy[id];
        return copy;
      }
      return { ...prev, [id]: clamped };
    });
  }

  async function handleSubmit() {
    if (selected.length === 0) {
      setShowEmpty(true);
      return;
    }
    setShowEmpty(false);
    setState("submitting");
    try {
      const res = await fetch("/api/account/wholesale/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: selected.map(({ product, quantity }) => ({ product_id: product.id, quantity })),
          note: note.trim(),
        }),
        cache: "no-store",
      });
      const data = (await res.json().catch(() => null)) as { order?: WholesaleOrder; error?: string } | null;

      if (!res.ok || !data?.order) {
        setState("error");
        return;
      }

      setQuantities({});
      setNote("");
      setOrders((prev) => [data.order!, ...prev]);
      setState("success");
      router.refresh();
    } catch {
      setState("error");
    }
  }

  return (
    <div className="space-y-12">
      {!catalogBlocked && (
        <section className="rounded-2xl border border-border p-6 md:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-[26px] font-normal">{t("account.wholesale.productsTitle")}</h2>
          {level && !isVip && (
            <span className="rounded-full border border-orange px-3 py-1 font-mono text-[11px] text-orange-dark">
              {t("account.wholesale.levelLabel")}: {level.name}
              {level.discount > 0 ? ` (${level.discount}%)` : ""}
            </span>
          )}
        </div>

        {isVip && (
          <p className="mt-6 rounded-xl border border-orange/30 bg-alt/50 p-4 text-[13px] leading-[1.6] text-body-muted">
            {t("account.wholesale.vipNotice")}
          </p>
        )}

        {products.length === 0 ? (
          <p className="mt-6 rounded-xl border border-border bg-alt/50 p-6 text-center text-[13px] text-body-muted">
            {t("account.wholesale.notAvailableBody")}
          </p>
        ) : (
          <>
            <ul className="mt-6 divide-y divide-border">
              {products.map((product) => (
                <li key={product.id} className="flex flex-wrap items-center justify-between gap-4 py-4">
                  <div className="min-w-0">
                    <p className="text-[15px] text-ink">{product.name}</p>
                    <p className="mt-0.5 font-mono text-[11px] text-body-muted">
                      {product.sku ? `${product.sku} · ` : ""}
                      {isVip ? (
                        <span className="text-orange-dark">{t("account.wholesale.priceTbd")}</span>
                      ) : (
                        formatVnd(product.wholesale_price ?? 0)
                      )}
                      {product.stock_quantity != null && (
                        <span className="ml-2 text-orange-dark">
                          · {t("account.wholesale.qty")}: {product.stock_quantity}
                        </span>
                      )}
                    </p>
                  </div>
                  <Stepper value={qtyOf(product.id)} onChange={(next) => setQty(product.id, next)} />
                </li>
              ))}
            </ul>

            <div className="mt-6">
              <label htmlFor="wholesale-note" className="block text-[13px] tracking-[0.06em] text-body-muted uppercase">
                {t("account.wholesale.noteLabel")}
              </label>
              <textarea
                id="wholesale-note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={3}
                maxLength={2000}
                placeholder={t("account.wholesale.notePlaceholder")}
                className="mt-2 w-full resize-y rounded-xl border border-border bg-kraft p-4 text-[14px] leading-[1.7] text-ink outline-none placeholder:text-body-muted focus:border-orange"
              />
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-border pt-5">
              {isVip ? (
                <p className="text-[14px] text-body-muted">{t("account.wholesale.priceTbd")}</p>
              ) : (
                <p className="text-[14px] text-body-muted">
                  {t("account.wholesale.total")}:{" "}
                  <span className="font-mono text-[18px] font-semibold text-ink">{formatVnd(total)}</span>
                </p>
              )}
              <button
                type="button"
                onClick={handleSubmit}
                disabled={state === "submitting" || selected.length === 0}
                className="rounded-full bg-ink px-8 py-3 text-[13px] tracking-[0.08em] text-kraft uppercase transition-colors hover:bg-orange-dark disabled:cursor-not-allowed disabled:opacity-40"
              >
                {state === "submitting" ? t("account.wholesale.submitting") : t("account.wholesale.submit")}
              </button>
            </div>

            {showEmpty && selected.length === 0 && (
              <p className="mt-3 text-[13px] text-orange-dark">{t("account.wholesale.emptyOrder")}</p>
            )}
            {state === "error" && <p className="mt-3 text-[13px] text-orange-dark">{t("account.wholesale.error")}</p>}
            {state === "success" && (
              <p className="mt-3 rounded-xl border border-border bg-alt/50 p-4 text-[13px] text-ink">
                <strong className="block font-display text-[16px]">{t("account.wholesale.successTitle")}</strong>
                {t("account.wholesale.successBody")}
              </p>
            )}
          </>
        )}
      </section>
      )}

      <section>
        <h2 className="font-display text-[26px] font-normal">{t("account.wholesale.ordersTitle")}</h2>
        <div className="mt-5 space-y-4">
          {orders.length === 0 ? (
            <p className="rounded-2xl border border-border p-8 text-center text-[13px] text-body-muted">
              {t("account.wholesale.noOrders")}
            </p>
          ) : (
            orders.map((order) => <WholesaleOrderCard key={order.id} order={order} />)
          )}
        </div>
      </section>
    </div>
  );
}

function Stepper({ value, onChange }: { value: number; onChange: (next: number) => void }) {
  return (
    <div className="flex h-10 items-center overflow-hidden rounded-full border border-border-strong bg-kraft">
      <button
        type="button"
        aria-label="Decrease quantity"
        onClick={() => onChange(value - 1)}
        disabled={value === 0}
        className="flex h-full w-10 cursor-pointer items-center justify-center text-[16px] transition-colors hover:bg-alt disabled:cursor-not-allowed disabled:opacity-40"
      >
        −
      </button>
      <input
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        value={value}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, "");
          onChange(digits === "" ? 0 : Number(digits));
        }}
        aria-label="Quantity"
        className="h-full w-12 border-x border-border-strong bg-alt text-center font-mono text-[15px] font-semibold tabular-nums outline-none"
      />
      <button
        type="button"
        aria-label="Increase quantity"
        onClick={() => onChange(value + 1)}
        className="flex h-full w-10 cursor-pointer items-center justify-center text-[16px] transition-colors hover:bg-alt"
      >
        +
      </button>
    </div>
  );
}

function WholesaleOrderCard({ order }: { order: WholesaleOrder }) {
  const { t } = useI18n();
  const hidePrices = order.is_vip && !order.priced;

  return (
    <div className="rounded-2xl border border-border p-6 transition-colors hover:border-orange">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="font-mono text-[12px] tracking-[0.1em] text-orange-dark uppercase">
            {t("account.wholesale.orderNumber")}
          </p>
          <p className="mt-1 font-mono text-[16px] text-ink">{order.order_number}</p>
          {order.date_created && (
            <p className="mt-1 font-mono text-[12px] text-body-muted">
              {t("account.wholesale.placed")} · {formatDate(order.date_created)}
              {order.level_name && !order.is_vip ? ` · ${order.level_name}` : ""}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-border px-3 py-1 font-mono text-[11px]">
            {t(`account.wholesale.paymentLabel.${order.payment_status}`, order.payment_status)}
          </span>
          <Badge tone={order.order_status}>
            {t(`account.wholesale.statusLabel.${order.order_status}`, order.order_status)}
          </Badge>
        </div>
      </div>

      <ul className="mt-4 divide-y divide-border border-t border-border pt-2">
        {order.items.map((item, i) => (
          <li key={i} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
            <div>
              <p className="text-[13px] text-ink">{item.name}</p>
              <p className="mt-0.5 font-mono text-[11px] text-body-muted">
                × {item.quantity}
                {!hidePrices && item.unit_price != null ? ` · ${formatVnd(item.unit_price)}` : ""}
              </p>
            </div>
            {!hidePrices && item.line_total != null ? (
              <p className="font-mono text-[13px] text-ink">{formatVnd(item.line_total)}</p>
            ) : null}
          </li>
        ))}
      </ul>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          {order.note && (
            <p className="text-[12px] text-body-muted">
              <span className="uppercase tracking-[0.06em]">{t("account.wholesale.note")}:</span>{" "}
              {order.note}
            </p>
          )}
          {order.has_invoice && (
            <a
              href={`/api/account/wholesale/invoices/${order.id}`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-block text-[12px] tracking-[0.06em] text-orange uppercase hover:text-ink"
            >
              {t("account.wholesale.viewInvoice")} →
            </a>
          )}
        </div>
        <p className="font-mono text-[14px] font-semibold text-ink">
          {hidePrices
            ? t("account.wholesale.priceTbd")
            : `${t("account.wholesale.totalLabel")}: ${formatVnd(order.total ?? 0)}`}
        </p>
      </div>
    </div>
  );
}

function Badge({ tone, children }: { tone: string; children: React.ReactNode }) {
  const palette: Record<string, string> = {
    pending: "border-orange text-orange-dark",
    approved: "border-orange-dark text-orange-dark",
    done: "border-orange-dark text-orange-dark",
    unapproved: "border-border text-body-muted",
    cancelled: "border-border text-body-muted",
  };
  return (
    <span className={`rounded-full border px-3 py-1 font-mono text-[11px] ${palette[tone] ?? palette.pending}`}>
      {children}
    </span>
  );
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

export function WholesaleBackLink() {
  const { t } = useI18n();
  const localizedPath = useLocalizedPath();
  return (
    <Link href={localizedPath("/account")} className="text-[13px] tracking-[0.08em] text-orange uppercase hover:text-ink">
      ← {t("account.wholesale.back")}
    </Link>
  );
}
