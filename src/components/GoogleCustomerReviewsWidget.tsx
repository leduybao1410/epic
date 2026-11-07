"use client";

import { useEffect } from "react";

type MerchantWidgetApi = {
  start: (options: { merchant_id: number; position: "RIGHT_BOTTOM" }) => void;
};

const MERCHANT_ID = 5869850579;

declare global {
  interface Window {
    merchantwidget?: MerchantWidgetApi;
  }
}

/** Google's store widget draws a single iframe into the document and throws
 *  ("Store widget iFrame already exists, blocking a second render") if it is
 *  asked to render a second time. That guard has to live for the lifetime of
 *  the document, not of a component instance: switching language client-side
 *  changes the `[lang]` route segment, which remounts the root layout's client
 *  tree while the browser document — and the iframe Google already injected —
 *  stays put. Starting again from the remounted effect threw inside React's
 *  commit phase and replaced the whole storefront with the built-in
 *  "This page couldn't load" error screen, so it is started at most once per
 *  document and never allowed to throw. */
let widgetStarted = false;

function startWidget() {
  if (widgetStarted) return;
  const api = window.merchantwidget;
  if (!api) return;

  widgetStarted = true;
  try {
    api.start({ merchant_id: MERCHANT_ID, position: "RIGHT_BOTTOM" });
  } catch (error) {
    // Third-party code must never take the page down. If Google rejects the
    // start (an iframe from an earlier render is still on the document, or the
    // script changed shape), the widget simply doesn't appear.
    console.warn("[google-customer-reviews] store widget did not start", error);
  }
}

/** Loads Google's optional Customer Reviews store widget on the storefront. */
export default function GoogleCustomerReviewsWidget() {
  useEffect(() => {
    let script = document.getElementById("merchantWidgetScript") as HTMLScriptElement | null;
    if (script) {
      if (window.merchantwidget) startWidget();
      else script.addEventListener("load", startWidget, { once: true });
    } else {
      script = document.createElement("script");
      script.id = "merchantWidgetScript";
      script.src = "https://www.gstatic.com/shopping/merchant/merchantwidget.js";
      script.defer = true;
      script.addEventListener("load", startWidget, { once: true });
      document.head.appendChild(script);
    }

    return () => {
      // Only the listener is torn down — the widget itself is document-scoped,
      // so it deliberately survives a remount (locale switch, route change).
      script?.removeEventListener("load", startWidget);
    };
  }, []);

  return null;
}
