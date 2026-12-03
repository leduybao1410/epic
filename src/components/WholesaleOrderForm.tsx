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
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useI18n } from "@/i18n/use-locale";
import { useLocalizedPath } from "@/hooks/useLocalizedPath";
import { parseWholesaleWeight, wholesaleLineTotal, wholesaleTotals } from "@/lib/wholesale-weight";
import { formatVnd } from "@/lib/currency";
import type { WholesaleOrder, WholesaleProduct } from "@/lib/wholesaleOrders";

type SubmitState = "idle" | "submitting" | "success" | "error";

export function WholesaleOrderForm({
  products,
  orders,
  revision,
  catalogBlocked = false,
}: {
  products: WholesaleProduct[];
  orders?: WholesaleOrder[];
  revision?: string;
  catalogBlocked?: boolean;
}) {
  const { t } = useI18n();
  const router = useRouter();

  const [weights, setWeights] = useState<Record<number, string>>({});
  const [note, setNote] = useState("");
  const [state, setState] = useState<SubmitState | "catalogChanged">("idle");
  const submitting = useRef(false);
  const previousRequest = useRef<{ payload: string; id: string } | null>(null);

  const selected = products.flatMap((product) => {
    const grams = parseWholesaleWeight(weights[product.id] ?? "");
    return grams === null ? [] : [{ product, grams }];
  });
  const invalid = products.some(({ id }) => weights[id]?.trim() && parseWholesaleWeight(weights[id]) === null);
  const amounts = wholesaleTotals(selected.reduce(
    (sum, { product, grams }) => sum + wholesaleLineTotal(product.price_per_kg, grams),
    0,
  ));

  async function handleSubmit() {
    if (submitting.current || selected.length === 0 || invalid || !revision) return;

    submitting.current = true;
    setState("submitting");
    try {
      const payload = {
        items: selected.map(({ product, grams }) => ({ product_id: product.id, weight_grams: grams })),
        note: note.trim(),
        revision,
      };
      const serialized = JSON.stringify(payload);
      if (previousRequest.current?.payload !== serialized) {
        previousRequest.current = { payload: serialized, id: crypto.randomUUID() };
      }
      const res = await fetch("/api/account/wholesale/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, request_id: previousRequest.current.id }),
        cache: "no-store",
      });
      const data = (await res.json().catch(() => null)) as { order?: WholesaleOrder; code?: string } | null;

      if (!res.ok || !data?.order) {
        const changed = data?.code === "wholesale_catalog_changed";
        setState(changed ? "catalogChanged" : "error");
        if (changed || res.status === 403) router.refresh();
        return;
      }

      previousRequest.current = null;
      setWeights({});
      setNote("");
      setState("success");
      router.refresh();
    } catch {
      setState("error");
    } finally {
      submitting.current = false;
    }
  }

  return (
    <div className="space-y-12">
      {!catalogBlocked && (
        <section className="rounded-2xl border border-border p-6 md:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-[26px] font-normal">{t("account.wholesale.productsTitle")}</h2>
        </div>

        {products.length === 0 ? (
          <p className="mt-6 rounded-xl border border-border bg-alt/50 p-6 text-center text-[13px] text-body-muted">
            {t("account.wholesale.noProducts")}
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
                      {formatVnd(product.price_per_kg)} / kg
                      {product.stock_quantity != null && (
                        <span className="ml-2 text-orange-dark">
                          · {t("account.wholesale.stockLabel")}: {product.stock_quantity}
                        </span>
                      )}
                    </p>
                  </div>
                  <label className="flex items-center gap-2 text-[13px]">
                    {t("account.wholesale.weight")}
                    <input
                      className="w-24 rounded-lg border border-border px-3 py-2 text-right"
                      inputMode="decimal"
                      value={weights[product.id] ?? ""}
                      placeholder="0"
                      aria-label={`${product.name} · ${t("account.wholesale.weight")}`}
                      disabled={state === "submitting"}
                      onChange={(event) => setWeights({ ...weights, [product.id]: event.target.value })}
                    />
                  </label>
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
                disabled={state === "submitting"}
                rows={3}
                maxLength={2000}
                placeholder={t("account.wholesale.notePlaceholder")}
                className="mt-2 w-full resize-y rounded-xl border border-border bg-kraft p-4 text-[14px] leading-[1.7] text-ink outline-none placeholder:text-body-muted focus:border-orange"
              />
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-border pt-5">
              <dl className="text-[14px]">
                <div><dt className="inline">{t("account.wholesale.subtotal")}</dt>{" "}<dd className="inline">{formatVnd(amounts.subtotal)}</dd></div>
                <div><dt className="inline">VAT (8%)</dt>{" "}<dd className="inline">{formatVnd(amounts.vat)}</dd></div>
                <div><dt className="inline">{t("account.wholesale.total")}</dt>{" "}<dd className="inline font-semibold">{formatVnd(amounts.total)}</dd></div>
              </dl>
              <button
                type="button"
                onClick={handleSubmit}
                disabled={state === "submitting" || invalid || selected.length === 0}
                className="rounded-full bg-ink px-8 py-3 text-[13px] tracking-[0.08em] text-kraft uppercase transition-colors hover:bg-orange-dark disabled:cursor-not-allowed disabled:opacity-40"
              >
                {state === "submitting" ? t("account.wholesale.submitting") : t("account.wholesale.submit")}
              </button>
            </div>

            {invalid && <p className="mt-3 text-[13px] text-orange-dark">{t("account.wholesale.invalidWeight")}</p>}
            {state === "catalogChanged" && <p role="status" className="mt-3 text-[13px] text-orange-dark">{t("account.wholesale.catalogChanged")}</p>}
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
          {!orders ? (
            <p className="rounded-2xl border border-border p-8 text-center text-[13px] text-body-muted">
              {t("account.wholesale.historyLoadError")}
            </p>
          ) : orders.length === 0 ? (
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
          {order.vat == null && (
            <span className="rounded-full border border-border px-3 py-1 font-mono text-[11px]">
              {t(`account.wholesale.paymentLabel.${order.payment_status}`, order.payment_status)}
            </span>
          )}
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
                {item.weight_grams ? `${item.weight_grams / 1000} kg` : `× ${item.quantity}`}
                {!hidePrices && item.unit_price != null ? ` · ${formatVnd(item.unit_price)}${item.weight_grams ? " / kg" : ""}` : ""}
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
          {order.cancel_reason && <p className="text-[12px] text-body-muted">{order.cancel_reason}</p>}
          {order.vat != null && order.subtotal != null && (
            <p className="text-[12px] text-body-muted">
              {t("account.wholesale.subtotal")} {formatVnd(order.subtotal)} · VAT (8%) {formatVnd(order.vat)}
            </p>
          )}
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
