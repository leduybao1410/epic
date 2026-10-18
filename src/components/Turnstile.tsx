"use client";

import { useEffect, useRef } from "react";

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, opts: TurnstileRenderOptions) => string;
      reset: (widgetId?: string) => void;
      remove: (widgetId?: string) => void;
    };
  }
}

type TurnstileRenderOptions = {
  sitekey: string;
  action?: string;
  theme?: "light" | "dark" | "auto";
  appearance?: "always" | "execute" | "interaction-only";
  "refresh-expired"?: "auto" | "manual" | "never";
  callback?: (token: string) => void;
  "expired-callback"?: () => void;
  "error-callback"?: () => void;
};

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";

/** Loads the Turnstile script at most once and resolves once `window.turnstile` is ready. */
function loadTurnstileScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined") {
      reject(new Error("Turnstile can only load in the browser"));
      return;
    }
    if (window.turnstile) {
      resolve();
      return;
    }
    const existing = document.querySelector<HTMLScriptElement>("script[data-turnstile]");
    if (existing) {
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", () => reject(new Error("Turnstile script failed to load")), { once: true });
      return;
    }
    const s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.async = true;
    s.defer = true;
    s.dataset.turnstile = "epic";
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("Turnstile script failed to load"));
    document.head.appendChild(s);
  });
}

/**
 * Renders a Cloudflare Turnstile challenge in "execute" (invisible) mode —
 * no checkbox for most visitors; a challenge only appears when Cloudflare's
 * risk analysis flags the request. The solved token is pushed up through
 * `onVerify`. Tokens are single-use, so the parent must remount this
 * component (bump its `key`) after any failed server-side verification to
 * mint a fresh token.
 */
export function Turnstile({
  action,
  onVerify,
  onError,
}: {
  /** Optional action label shown in the Cloudflare dashboard. */
  action?: string;
  onVerify: (token: string) => void;
  onError?: () => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);
  const callbacksRef = useRef({ onVerify, onError });

  // Keep the ref fresh each render so the widget's callbacks never see a
  // stale closure — run after render (not during), per React's ref rules.
  useEffect(() => {
    callbacksRef.current = { onVerify, onError };
  });

  useEffect(() => {
    let cancelled = false;

    if (!SITE_KEY) {
      // Unconfigured: nothing to render. Forms hold submit until a token
      // exists, so they stay safely unusable until the key is set.
      console.warn("Turnstile: NEXT_PUBLIC_TURNSTILE_SITE_KEY is not set — the widget will not render.");
      return;
    }

    // Clear any stale token from a previous instance of this widget.
    callbacksRef.current.onVerify("");

    const container = containerRef.current;
    if (!container) return;

    const start = () => {
      loadTurnstileScript()
        .then(() => {
          if (cancelled || !window.turnstile || !containerRef.current) return;
          widgetIdRef.current = window.turnstile.render(containerRef.current, {
            sitekey: SITE_KEY,
            ...(action ? { action } : {}),
            appearance: "execute",
            "refresh-expired": "auto",
            theme: "light",
            callback: (token) => callbacksRef.current.onVerify(token),
            "expired-callback": () => {
              callbacksRef.current.onVerify("");
              callbacksRef.current.onError?.();
            },
            "error-callback": () => {
              callbacksRef.current.onVerify("");
              callbacksRef.current.onError?.();
            },
          });
        })
        .catch((err) => {
          console.error("Turnstile failed to initialise", err);
          callbacksRef.current.onVerify("");
          callbacksRef.current.onError?.();
        });
    };

    // Defer the Cloudflare challenge script (and the ~700KB+ of challenge
    // resources it pulls in) until the widget actually approaches the
    // viewport. Loading it eagerly on mount put that third-party work on the
    // homepage's critical path even though the form sits far below the fold
    // (see PAGESPEED_PLAN.md). Falls back to loading immediately where
    // IntersectionObserver is unavailable.
    let observer: IntersectionObserver | undefined;
    if (typeof IntersectionObserver === "undefined") {
      start();
    } else {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            observer?.disconnect();
            start();
          }
        },
        { rootMargin: "300px" },
      );
      observer.observe(container);
    }

    return () => {
      cancelled = true;
      observer?.disconnect();
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // Widget already gone — nothing to clean up.
        }
        widgetIdRef.current = null;
      }
    };
  }, [action]);

  return <div ref={containerRef} />;
}
