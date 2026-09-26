"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { useI18n } from "@/i18n/use-locale";
import { useLocalizedPath } from "@/hooks/useLocalizedPath";
import { formatVnd } from "@/lib/currency";
import type { OrderLookupResult } from "@/lib/orderLookup";

type LookupState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "found"; result: OrderLookupResult }
  | { status: "not-found" }
  | { status: "error"; message: string };

export function TrackOrderForm({
  lang,
  initialResult,
  initialNotFound,
}: {
  lang: string;
  initialResult?: OrderLookupResult | null;
  initialNotFound?: boolean;
}) {
  return (
    <Suspense fallback={null}>
      <TrackOrderContent
        key={lang}
        initialResult={initialResult}
        initialNotFound={initialNotFound}
      />
    </Suspense>
  );
}

function TrackOrderContent({
  initialResult,
  initialNotFound,
}: {
  initialResult?: OrderLookupResult | null;
  initialNotFound?: boolean;
}) {
  const params = useSearchParams();
  const { t } = useI18n();
  const localizedPath = useLocalizedPath();

  const initialCode = params.get("code") ?? "";
  const [code, setCode] = useState(initialCode);
  // The server already looked the code up (see [lang]/track/page.tsx), so the
  // result is in the initial HTML. Only fall back to a client fetch when the
  // URL had a code but the server pass didn't return a definite answer.
  const [state, setState] = useState<LookupState>(() => {
    if (initialResult) return { status: "found", result: initialResult };
    if (initialNotFound) return { status: "not-found" };
    return initialCode ? { status: "loading" } : { status: "idle" };
  });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = code.trim().replace(/^#+/, "").toUpperCase();
    if (!trimmed.startsWith("EPIC-") || trimmed.length < 11) {
      setState({ status: "error", message: t("track.errorCode") });
      return;
    }
    setState({ status: "loading" });
    try {
      const res = await fetch(`/api/order-lookup?code=${encodeURIComponent(trimmed)}`, {
        cache: "no-store",
      });
      if (res.status === 404) {
        setState({ status: "not-found" });
        return;
      }
      if (!res.ok) {
        setState({ status: "error", message: t("track.errorGeneric") });
        return;
      }
      const result: OrderLookupResult = await res.json();
      setState({ status: "found", result });
    } catch {
      setState({ status: "error", message: t("track.errorGeneric") });
    }
  }

  return (
    <div className="px-5 md:px-14 pt-[76px] pb-24">
      <div className="mx-auto max-w-[720px]">
        <header>
          <p className="font-mono text-[13px] tracking-[0.16em] text-orange-dark uppercase">
            {t("track.eyebrow")}
          </p>
          <h1 className="mt-3 font-display text-[48px] leading-[1.02] font-normal">
            {t("track.title")}
          </h1>
          <p className="mt-3 max-w-[540px] text-[15px] leading-[1.7] text-body-muted">
            {t("track.body")}
          </p>
        </header>

        <form onSubmit={submit} className="mt-10 flex flex-col gap-3 sm:flex-row">
          <input
            type="text"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder={t("track.placeholder")}
            inputMode="text"
            autoComplete="off"
            spellCheck={false}
            className="w-full flex-1 rounded-lg border border-border-strong bg-transparent px-4 py-[12px] font-mono text-[15px] tracking-[0.08em] uppercase"
          />
          <button
            type="submit"
            disabled={state.status === "loading"}
            className="shrink-0 rounded-full bg-ink px-[26px] py-[13px] text-[13px] tracking-[0.08em] text-kraft uppercase transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {state.status === "loading" ? t("track.searching") : t("track.button")}
          </button>
        </form>

        {state.status === "error" && (
          <p className="mt-5 text-[13px] text-orange-dark">{state.message}</p>
        )}

        {state.status === "not-found" && (
          <div className="mt-10 rounded-2xl border border-border p-8">
            <p className="font-display text-[22px] text-ink">{t("track.notFoundTitle")}</p>
            <p className="mt-2 text-[13px] leading-[1.7] text-body-muted">
              {t("track.notFoundBody")}
            </p>
          </div>
        )}

        {state.status === "found" && <ResultCard result={state.result} />}

        <Link
          href={localizedPath("/")}
          className="mt-12 inline-block text-[13px] tracking-[0.08em] text-orange uppercase hover:text-ink"
        >
          {t("track.backHome")}
        </Link>
      </div>
    </div>
  );
}

function ResultCard({ result }: { result: OrderLookupResult }) {
  const { t } = useI18n();
  const statusLabel = statusLabels(t, result.status);

  return (
    <div className="mt-10 space-y-6">
      <div className="rounded-2xl border border-border p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="font-mono text-[12px] tracking-[0.1em] text-orange-dark uppercase">
              {t("track.status")}
            </p>
            <p className="mt-1 font-display text-[22px] text-ink">{statusLabel}</p>
            {result.dateCreated && (
              <p className="mt-1 font-mono text-[12px] text-body-muted">
                {t("track.date")} · {formatDate(result.dateCreated)}
              </p>
            )}
          </div>
          {!result.isPaid && result.codAmount > 0 && (
            <div className="rounded-full border border-orange px-4 py-2 text-right">
              <p className="font-mono text-[10px] tracking-[0.08em] text-body-muted uppercase">
                {t("track.codDue")}
              </p>
              <p className="font-mono text-[15px] text-ink">{formatVnd(result.codAmount)}</p>
            </div>
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-border p-6">
        <p className="font-mono text-[12px] tracking-[0.1em] text-orange-dark uppercase">
          {t("track.tracking")}
        </p>
        {result.trackingCode ? (
          <div className="mt-4 space-y-4">
            <div className="flex flex-wrap items-center gap-4">
              <span className="font-mono text-[18px] tracking-[0.06em] text-ink">
                {result.trackingCode}
              </span>
              {result.trackingUrl && (
                <a
                  href={result.trackingUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-full border-[1.5px] border-ink px-[18px] py-[8px] text-[12px] tracking-[0.06em] text-ink uppercase transition-colors hover:bg-ink hover:text-kraft"
                >
                  {t("track.tracking")}
                </a>
              )}
            </div>
            {result.expectedDelivery && (
              <p className="text-[13px] text-body-muted">
                {t("track.eta")}: <span className="text-ink">{result.expectedDelivery}</span>
              </p>
            )}
          </div>
        ) : (
          <p className="mt-4 text-[13px] leading-[1.6] text-body-muted">
            {t("track.notShipped")}
          </p>
        )}
      </div>

      <div className="rounded-2xl border border-border p-6">
        <p className="font-mono text-[12px] tracking-[0.1em] text-orange-dark uppercase">
          {t("track.orderNumber")}
        </p>
        <p className="mt-2 font-mono text-[15px] text-ink">{result.orderNumber}</p>
        {result.paymentMethodTitle && (
          <p className="mt-1 text-[13px] text-body-muted">
            {t("track.payment")}: {result.paymentMethodTitle}
          </p>
        )}
      </div>
    </div>
  );
}

function statusLabels(t: (k: string, fallback?: string) => string, status: string): string {
  switch (status) {
    case "pending":
      return t("track.pending");
    case "processing":
      return t("track.processing");
    case "on-hold":
      return t("track.on-hold");
    case "completed":
      return t("track.completed");
    case "cancelled":
      return t("track.cancelled");
    case "refunded":
      return t("track.refunded");
    case "failed":
      return t("track.failed");
    default:
      return status;
  }
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}
