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

/** Loads Google's optional Customer Reviews store widget on the storefront. */
export default function GoogleCustomerReviewsWidget() {
  useEffect(() => {
    let active = true;
    const startWidget = () => {
      if (active) window.merchantwidget?.start({ merchant_id: MERCHANT_ID, position: "RIGHT_BOTTOM" });
    };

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
      active = false;
      script?.removeEventListener("load", startWidget);
    };
  }, []);

  return null;
}
