"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/use-locale";
import { useLocalizedPath } from "@/hooks/useLocalizedPath";
import { useCart } from "@/components/CartContext";
import type { Bean, GrindType, RoastType } from "@/lib/data";
import type { CartItemVariation } from "@/components/CartContext";

type ReorderLine = {
  bean: Bean;
  quantity: number;
  grind: GrindType;
  roasting: RoastType;
  variation: CartItemVariation | null;
};

type ReorderButtonState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "message"; kind: "error" | "warning"; text: string };

/**
 * "Reorder" action shared by the order-history list and the order-detail
 * page: calls /api/account/reorder/[orderId], drops every resolved line back
 * into the bag, then either goes straight to checkout (all items re-added)
 * or reports which items couldn't be re-added (deleted / out of stock).
 */
export function ReorderButton({ orderId }: { orderId: number }) {
  const { t } = useI18n();
  const router = useRouter();
  const localizedPath = useLocalizedPath();
  const { addToBag, closeSidebar } = useCart();
  const [state, setState] = useState<ReorderButtonState>({ status: "idle" });

  async function handleClick() {
    if (state.status === "loading") return;
    setState({ status: "loading" });
    try {
      const res = await fetch(`/api/account/reorder/${orderId}`, { method: "POST" });
      const data = (await res.json().catch(() => null)) as {
        lines?: ReorderLine[];
        unresolved?: string[];
        error?: string;
      } | null;
      if (!res.ok) {
        setState({ status: "message", kind: "error", text: data?.error ?? t("account.reorderError") });
        return;
      }
      if (!data?.lines || data.lines.length === 0) {
        setState({ status: "message", kind: "error", text: t("account.reorderNothing") });
        return;
      }

      for (const line of data.lines) {
        addToBag(line.bean, line.quantity, line.grind, line.roasting, line.variation);
      }
      closeSidebar();

      if (data.unresolved && data.unresolved.length > 0) {
        setState({ status: "message", kind: "warning", text: t("account.reorderUnresolved") });
        return;
      }
      router.push(localizedPath("/checkout"));
    } catch {
      setState({ status: "message", kind: "error", text: t("account.reorderError") });
    }
  }

  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        onClick={handleClick}
        disabled={state.status === "loading"}
        className="rounded-full border-[1.5px] border-ink px-[18px] py-[8px] text-[12px] tracking-[0.06em] text-ink uppercase transition-colors hover:bg-ink hover:text-kraft disabled:cursor-not-allowed disabled:opacity-60"
      >
        {state.status === "loading" ? t("account.reordering") : t("account.reorder")}
      </button>
      {state.status === "message" && (
        <p
          className={`text-[12px] leading-[1.6] ${
            state.kind === "error" ? "text-orange-dark" : "text-body-muted"
          }`}
        >
          {state.text}
        </p>
      )}
    </div>
  );
}
