"use client";

import { useEffect, useState } from "react";
import Script from "next/script";
import { usePathname } from "next/navigation";
import { useReportWebVitals } from "next/web-vitals";
import { sanitizeCampaignAttribution } from "@/lib/attribution";
import {
  GA_CONSENT_EVENT,
  GA_MEASUREMENT_ID,
  hasAnalyticsConsent,
  trackWebVitals,
} from "@/lib/analytics";

/**
 * GA4 (Google Analytics 4) loader + pageview tracking.
 *
 * Rendered from the root layout. The gtag snippet only mounts when
 * NEXT_PUBLIC_GA_MEASUREMENT_ID is set (the site's standard fail-closed
 * pattern — local/dev builds without the env var ship no analytics at all).
 *
 * Two scripts are injected: the inline init runs `afterInteractive` (tiny,
 * and sets Consent Mode before anything else), and the external gtag.js runs
 * `lazyOnload` so its ~170KB is fetched once the browser is idle rather than
 * during hydration — page_view/web-vitals events simply queue in `dataLayer`
 * until it arrives. (Historically both were `afterInteractive`; `gtag.js` was
 * moved to `lazyOnload` because it sat on the mobile critical path, see
 * PAGESPEED_PLAN.md.) Ordering is still guaranteed: the inline <script>
 * executes synchronously the instant it's inserted, defining `window.gtag`
 * and queueing config into `dataLayer` before the external script's network
 * fetch could ever resolve and start draining that queue.
 *
 * `send_page_view: false` disables the script's automatic first pageview so
 * the route-change effect below is the single source of page_view events —
 * that's what keeps Next.js client-side navigations (the [lang] routes) and
 * the initial load from double-firing.
 *
 * Basic consent: the GA tag is not mounted until the visitor accepts analytics.
 * Ads storage remains denied because the storefront does not use Google Ads.
 */
export function GoogleAnalytics() {
  const pathname = usePathname();
  const [analyticsAllowed, setAnalyticsAllowed] = useState(false);

  useReportWebVitals(trackWebVitals);

  useEffect(() => {
    if (!GA_MEASUREMENT_ID) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- synchronize initial state from the persisted consent choice.
    setAnalyticsAllowed(hasAnalyticsConsent());

    const onConsentChange = (event: Event) => {
      const detail = (event as CustomEvent<"granted" | "denied">).detail;
      setAnalyticsAllowed(detail === "granted");
      window.gtag?.("consent", "update", {
        analytics_storage: detail === "granted" ? "granted" : "denied",
        ad_storage: "denied",
        ad_user_data: "denied",
        ad_personalization: "denied",
      });
    };
    window.addEventListener(GA_CONSENT_EVENT, onConsentChange);
    return () => window.removeEventListener(GA_CONSENT_EVENT, onConsentChange);
  }, []);

  useEffect(() => {
    if (!GA_MEASUREMENT_ID || !analyticsAllowed) return;
    const currentUrl = new URL(window.location.href);
    const campaignValues = sanitizeCampaignAttribution(
      Object.fromEntries(currentUrl.searchParams.entries()),
    );
    const campaign = new URLSearchParams(campaignValues);
    const campaignQuery = campaign.toString();
    const pageLocation = `${currentUrl.origin}${pathname}${campaignQuery ? `?${campaignQuery}` : ""}`;
    window.gtag?.("event", "page_view", {
      page_path: pathname,
      page_location: pageLocation,
      page_title: document.title,
    });
  }, [analyticsAllowed, pathname]);

  if (!GA_MEASUREMENT_ID || !analyticsAllowed) return null;

  const initScript = `
    window.dataLayer = window.dataLayer || [];
    window.gtag = function gtag(){ dataLayer.push(arguments); }
    gtag('consent', 'default', {
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
      analytics_storage: 'granted'
    });
    gtag('js', new Date());
    gtag('config', '${GA_MEASUREMENT_ID}', { send_page_view: false });
  `;

  return (
    <>
      <Script
        id="gtag-init"
        strategy="afterInteractive"
        dangerouslySetInnerHTML={{ __html: initScript }}
      />
      <Script
        id="gtag-js"
        src={`https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`}
        strategy="lazyOnload"
      />
    </>
  );
}
