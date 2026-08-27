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
 * Two scripts are injected, both `afterInteractive` (matching Next.js's own
 * documented Google Analytics pattern — `beforeInteractive` is reserved for
 * scripts declared directly in the root layout file itself; this component
 * is a separate "use client" module imported into that layout, which Next
 * can't hoist into the pre-hydration <head>, so using beforeInteractive here
 * silently fell back to a plain client-side render and tripped React's
 * "Encountered a script tag while rendering React component" warning):
 *  - an inline init that defines `window.dataLayer` / `window.gtag` and
 *    queues the Consent Mode default + config.
 *  - the external gtag.js.
 * Ordering is still guaranteed without beforeInteractive: sibling client
 * components' mount effects run in JSX declaration order, and a `src`-less
 * inline <script> executes synchronously the instant it's inserted into the
 * DOM — so the consent-default push always lands in `dataLayer` before the
 * second effect appends gtag.js, well before gtag.js's own network fetch
 * resolves and starts draining that queue. The page_view event fired by the
 * effect below is likewise always queued behind the config call above it.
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
      <Script
        id="gtag-init"
        strategy="afterInteractive"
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
