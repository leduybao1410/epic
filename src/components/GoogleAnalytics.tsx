"use client";

import { useEffect } from "react";
import Script from "next/script";
import { usePathname } from "next/navigation";
import { useReportWebVitals } from "next/web-vitals";
import { GA_MEASUREMENT_ID, trackWebVitals } from "@/lib/analytics";

/**
 * GA4 (Google Analytics 4) loader + pageview tracking.
 *
 * Rendered from the root layout. The gtag snippet only mounts when
 * NEXT_PUBLIC_GA_MEASUREMENT_ID is set (the site's standard fail-closed
 * pattern — local/dev builds without the env var ship no analytics at all).
 *
 * Two scripts are injected:
 *  - a `beforeInteractive` inline init that defines `window.dataLayer` /
 *    `window.gtag` and queues the Consent Mode default + config. Because it
 *    runs before hydration, the page_view event fired by the effect below is
 *    queued behind it (in order) rather than dropped.
 *  - the external gtag.js, loaded `afterInteractive`.
 *
 * `send_page_view: false` disables the script's automatic first pageview so
 * the route-change effect below is the single source of page_view events —
 * that's what keeps Next.js client-side navigations (the [lang] routes) and
 * the initial load from double-firing.
 *
 * Consent Mode v2: this site only uses GA4 analytics — no Google Ads, remarketing
 * or ad personalization — so ad_* storage is denied outright and analytics
 * storage is granted. If a consent banner is ever added, change this default
 * to 'denied' and push `gtag('consent','update', ...)` on user choice.
 */
export function GoogleAnalytics() {
  const pathname = usePathname();

  useReportWebVitals(trackWebVitals);

  useEffect(() => {
    if (!GA_MEASUREMENT_ID) return;
    window.gtag?.("event", "page_view", {
      page_path: pathname,
      page_location: window.location.href,
      page_title: document.title,
    });
  }, [pathname]);

  if (!GA_MEASUREMENT_ID) return null;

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
      {/* BeforeInteractive is the documented App Router pattern for an init
          snippet (root layout), not the pages-router _document case this
          rule targets — consent defaults must run before gtag.js loads. */}
      {/* eslint-disable-next-line @next/next/no-before-interactive-script-outside-document */}
      <Script
        id="gtag-init"
        strategy="beforeInteractive"
        dangerouslySetInnerHTML={{ __html: initScript }}
      />
      <Script
        id="gtag-js"
        src={`https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`}
        strategy="afterInteractive"
      />
    </>
  );
}
