"use client";

import { useEffect, useState } from "react";
import type { GoogleCustomerReviewsPayload } from "@/lib/google-customer-reviews";

type Props = { orderId: string };

declare global {
  interface Window {
    renderOptIn?: () => void;
    gapi?: {
      load: (name: string, callback: () => void) => void;
      surveyoptin?: {
        render: (options: GoogleCustomerReviewsPayload & { opt_in_style: string }) => void;
      };
    };
  }
}

function isPayload(value: unknown, orderId: string): value is GoogleCustomerReviewsPayload {
  if (!value || typeof value !== "object") return false;
  const payload = value as Partial<GoogleCustomerReviewsPayload>;
  return (
    payload.order_id === orderId &&
    typeof payload.merchant_id === "number" &&
    typeof payload.email === "string" &&
    payload.delivery_country === "VN" &&
    typeof payload.estimated_delivery_date === "string"
  );
}

export default function GoogleCustomerReviewsOptIn({ orderId }: Props) {
  const [payload, setPayload] = useState<GoogleCustomerReviewsPayload | null>(null);

  useEffect(() => {
    if (!orderId) return;
    let active = true;
    fetch(`/api/google-customer-reviews/confirmation?orderNumber=${encodeURIComponent(orderId)}`, {
      cache: "no-store",
      credentials: "same-origin",
    })
      .then(async (response) => {
        if (!response.ok) return null;
        const value: unknown = await response.json();
        return isPayload(value, orderId) ? value : null;
      })
      .then((value) => {
        if (active && value) setPayload(value);
      })
      .catch(() => {
        // A missing/expired credential or network error never blocks the order receipt.
      });
    return () => { active = false; };
  }, [orderId]);

  useEffect(() => {
    if (!payload) return;
    let rendered = false;
    const render = () => {
      if (rendered || !window.gapi) return;
      rendered = true;
      window.gapi.load("surveyoptin", () => {
        window.gapi?.surveyoptin?.render({ ...payload, opt_in_style: "CENTER_DIALOG" });
      });
    };

    window.renderOptIn = render;
    const script = document.createElement("script");
    script.src = "https://apis.google.com/js/platform.js?onload=renderOptIn";
    script.async = true;
    script.defer = true;
    script.onerror = () => {
      if (window.renderOptIn === render) delete window.renderOptIn;
    };
    document.body.appendChild(script);

    return () => {
      if (window.renderOptIn === render) delete window.renderOptIn;
      script.remove();
    };
  }, [payload]);

  return null;
}
