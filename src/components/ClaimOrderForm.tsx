"use client";

import { useState } from "react";
import { useI18n } from "@/i18n/use-locale";

type ClaimState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "success" }
  | { status: "already" }
  | { status: "error"; message: string };

/**
 * Links an existing guest order into the signed-in account. The order code is
 * the unguessable EPIC- code from the confirmation email; ownership is proven
 * by matching the email or phone used at checkout.
 */
export function ClaimOrderForm() {
  const { t } = useI18n();
  const [orderCode, setOrderCode] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [state, setState] = useState<ClaimState>({ status: "idle" });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const code = orderCode.trim().toUpperCase();
    const trimmedEmail = email.trim();
    const trimmedPhone = phone.trim();
    if (!code || (!trimmedEmail && !trimmedPhone)) return;

    setState({ status: "loading" });
    try {
      const res = await fetch("/api/account/claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderCode: code,
          email: trimmedEmail || undefined,
          phone: trimmedPhone || undefined,
        }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        if (res.status === 404) {
          setState({ status: "error", message: t("account.claimNotFound") });
        } else if (res.status === 403) {
          setState({ status: "error", message: t("account.claimNoMatch") });
        } else {
          setState({ status: "error", message: data?.error ?? t("account.claimError") });
        }
        return;
      }
      setState({ status: "success" });
    } catch {
      setState({ status: "error", message: t("account.claimError") });
    }
  }

  if (state.status === "success") {
    return (
      <div className="rounded-2xl border border-border p-8 text-center">
        <p className="font-display text-[22px] text-ink">{t("account.claimSuccess")}</p>
        <p className="mt-2 text-[13px] text-body-muted">{t("account.claimAlready")}</p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <label htmlFor="claim-code" className="text-[13px] tracking-[0.06em] text-body-muted uppercase">
          {t("account.claimCodeLabel")}
        </label>
        <input
          id="claim-code"
          type="text"
          value={orderCode}
          onChange={(e) => setOrderCode(e.target.value.toUpperCase())}
          placeholder={t("account.claimCodePlaceholder")}
          autoComplete="off"
          spellCheck={false}
          className="rounded-lg border border-border-strong bg-transparent px-4 py-[12px] font-mono text-[15px] tracking-[0.08em] uppercase"
        />
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="claim-email" className="text-[13px] tracking-[0.06em] text-body-muted uppercase">
          {t("account.claimEmailLabel")}
        </label>
        <input
          id="claim-email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder={t("account.claimEmailPlaceholder")}
          autoComplete="email"
          className="rounded-lg border border-border-strong bg-transparent px-4 py-[12px] text-[15px]"
        />
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="claim-phone" className="text-[13px] tracking-[0.06em] text-body-muted uppercase">
          {t("account.claimPhoneLabel")}
        </label>
        <input
          id="claim-phone"
          type="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder={t("account.claimPhonePlaceholder")}
          autoComplete="tel"
          className="rounded-lg border border-border-strong bg-transparent px-4 py-[12px] text-[15px]"
        />
      </div>

      <button
        type="submit"
        disabled={state.status === "loading" || !orderCode.trim() || (!email.trim() && !phone.trim())}
        className="mt-2 shrink-0 rounded-full bg-ink px-[26px] py-[13px] text-[13px] tracking-[0.08em] text-kraft uppercase transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {state.status === "loading" ? t("account.claimLinking") : t("account.claimSubmit")}
      </button>

      {state.status === "error" && (
        <p className="text-[13px] text-orange-dark">{state.message}</p>
      )}
    </form>
  );
}
