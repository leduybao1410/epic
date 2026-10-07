"use client";

import { useEffect } from "react";

const MERCHANT_ID = 5869850579;
const DELIVERY_ESTIMATE_DAYS = 5;

declare global {
  interface Window {
    renderOptIn?: () => void;
    gapi?: {
      load: (name: string, callback: () => void) => void;
      surveyoptin?: {
        render: (options: {
          merchant_id: number;
          order_id: string;
          email: string;
          delivery_country: string;
          estimated_delivery_date: string;
          opt_in_style: string;
        }) => void;
      };
    };
  }
}

type Props = {
  orderId: string;
  email: string;
};

function estimatedDeliveryDate(): string {
  // The storefront currently has no carrier-provided delivery ETA at order
  // confirmation. Use a conservative five-calendar-day estimate in Vietnam.
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const estimate = new Date(`${today}T00:00:00Z`);
  estimate.setUTCDate(estimate.getUTCDate() + DELIVERY_ESTIMATE_DAYS);
  return estimate.toISOString().slice(0, 10);
}

export default function GoogleCustomerReviewsOptIn({ orderId, email }: Props) {
  useEffect(() => {
    const normalizedEmail = email.trim();
    if (!orderId || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) return;

    let rendered = false;
    const render = () => {
      if (rendered || !window.gapi) return;
      rendered = true;
      window.gapi.load("surveyoptin", () => {
        window.gapi?.surveyoptin?.render({
          merchant_id: MERCHANT_ID,
          order_id: orderId,
          email: normalizedEmail,
          delivery_country: "VN",
          estimated_delivery_date: estimatedDeliveryDate(),
          opt_in_style: "CENTER_DIALOG",
        });
      });
    };

    window.renderOptIn = render;
    // Google requires this module to be installed directly on the confirmation
    // page; it cannot be injected through Google Tag Manager.
    const script = document.createElement("script");
    script.src = "https://apis.google.com/js/platform.js?onload=renderOptIn";
    script.async = true;
    script.defer = true;
    document.body.appendChild(script);

    return () => {
      if (window.renderOptIn === render) delete window.renderOptIn;
      script.remove();
    };
  }, [orderId, email]);

  return null;
}
