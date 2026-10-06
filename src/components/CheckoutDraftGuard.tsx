"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/use-locale";
import { saveCheckoutDraft, type CheckoutDraft } from "@/lib/checkoutDraft";

/**
 * Watches a partially-filled checkout form and, when the customer tries to
 * leave (an in-app link click, the browser back button, reload/close), offers
 * to save their details as a draft that the checkout page re-fills next time.
 *
 * Rendering is a native `<dialog>`; the blocking logic is listener-based:
 *  - `click` (capture) intercepts same-origin anchor navigation,
 *  - `popstate` intercepts SPA back by re-seeding a history entry,
 *  - `beforeunload` is the native safety net for reload/close/external nav
 *    (the browser only shows its own generic prompt there).
 * When the customer chooses to leave, `allowLeaveRef` is flipped so the guard
 * releases, and the intended destination is applied.
 */

type PendingLeave = { kind: "href"; href: string } | { kind: "back" } | null;
type LeaveRef = { current: boolean };

export function CheckoutDraftGuard({
  active,
  dirty,
  data,
  allowLeaveRef,
}: {
  /** Whether the guard should be armed (i.e. the checkout form is on screen). */
  active: boolean;
  /** Whether there is save-worthy, customer-entered data right now. */
  dirty: boolean;
  /** Current form values, snapshotted when the customer saves. */
  data: CheckoutDraft;
  /** Parent-owned ref set to true when a programmatic navigation should bypass the guard. */
  allowLeaveRef?: LeaveRef;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);

  // Kept in refs so the global listeners read current values without rebinding.
  const activeRef = useRef(active);
  const dirtyRef = useRef(dirty);
  const dataRef = useRef(data);
  const releasedRef = useRef(false);
  const pendingRef = useRef<PendingLeave>(null);

  useEffect(() => {
    activeRef.current = active;
  }, [active]);
  useEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);
  useEffect(() => {
    dataRef.current = data;
  }, [data]);

  function isBlocked() {
    if (!activeRef.current || !dirtyRef.current) return false;
    return !(releasedRef.current || allowLeaveRef?.current);
  }

  // Reflect `open` onto the native dialog.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  // Intercept in-app link clicks.
  useEffect(() => {
    function onClick(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (!isBlocked()) return;

      const anchor = event.target instanceof Element ? event.target.closest("a") : null;
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (anchor.target === "_blank" || anchor.hasAttribute("download")) return;

      const href = anchor.getAttribute("href");
      if (!href || href.startsWith("#")) return;

      let url: URL;
      try {
        url = new URL(anchor.href, window.location.href);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin) return;
      if (url.pathname + url.search === window.location.pathname + window.location.search) return;

      event.preventDefault();
      event.stopPropagation();
      pendingRef.current = { kind: "href", href: `${url.pathname}${url.search}${url.hash}` };
      setOpen(true);
    }

    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowLeaveRef]);

  // Intercept the browser back button (SPA navigation doesn't fire beforeunload).
  useEffect(() => {
    if (!active || !dirty) return;

    const path = window.location.pathname + window.location.search;
    const markerState = {
      ...(typeof window.history.state === "object" && window.history.state
        ? (window.history.state as Record<string, unknown>)
        : {}),
      epicCheckoutDraftGuard: true,
    };

    window.history.pushState(markerState, "", path);

    function onPopState() {
      if (!isBlocked()) return;
      // Put the customer back on the checkout entry and ask instead of leaving.
      window.history.pushState(markerState, "", path);
      pendingRef.current = { kind: "back" };
      setOpen(true);
    }

    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, dirty, allowLeaveRef]);

  // Native safety net for reload/close/external navigation.
  useEffect(() => {
    function onBeforeUnload(event: BeforeUnloadEvent) {
      if (!isBlocked()) return;
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowLeaveRef]);

  function release() {
    releasedRef.current = true;
    if (allowLeaveRef) allowLeaveRef.current = true;
  }

  function performLeave() {
    const pending = pendingRef.current;
    pendingRef.current = null;
    setOpen(false);
    release();

    if (pending?.kind === "href") {
      router.push(pending.href);
    } else {
      // Step over the guard entry we seeded, landing on the real previous page.
      window.history.go(-2);
    }
  }

  function handleSaveAndLeave() {
    saveCheckoutDraft({ ...dataRef.current, savedAt: Date.now() });
    performLeave();
  }

  function handleStay() {
    pendingRef.current = null;
    setOpen(false);
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="checkout-draft-title"
      aria-describedby="checkout-draft-description"
      onCancel={(event) => {
        event.preventDefault();
        handleStay();
      }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[440px] overflow-y-auto rounded-[22px] border border-border-strong bg-kraft p-0 text-ink shadow-2xl backdrop:bg-ink/60 backdrop:backdrop-blur-sm"
    >
      <div className="p-6">
        <h2 id="checkout-draft-title" className="font-display text-[24px] leading-tight">
          {t("checkout.draft.title")}
        </h2>
        <p
          id="checkout-draft-description"
          className="mt-3 text-[14px] leading-[1.6] text-body-muted"
        >
          {t("checkout.draft.body")}
        </p>
        <div className="mt-6 flex flex-col gap-3">
          <button
            type="button"
            onClick={handleSaveAndLeave}
            className="min-h-12 cursor-pointer rounded-full border-[1.5px] border-ink bg-ink px-6 text-[13px] tracking-[0.08em] text-kraft uppercase transition-opacity hover:opacity-90"
          >
            {t("checkout.draft.save")}
          </button>
          <button
            type="button"
            onClick={performLeave}
            className="min-h-12 cursor-pointer rounded-full border border-border-strong px-6 text-[13px] tracking-[0.05em] text-ink transition-colors hover:border-ink"
          >
            {t("checkout.draft.discard")}
          </button>
          <button
            type="button"
            onClick={handleStay}
            className="min-h-10 cursor-pointer text-[13px] text-body-muted underline underline-offset-4 transition-colors hover:text-ink"
          >
            {t("checkout.draft.stay")}
          </button>
        </div>
      </div>
    </dialog>
  );
}
