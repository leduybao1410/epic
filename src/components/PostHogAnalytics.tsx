"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { sanitizeCampaignAttribution } from "@/lib/attribution";
import {
  ANALYTICS_CONSENT_EVENT,
  POSTHOG_KEY,
  applyAnalyticsConsent,
  hasAnalyticsConsent,
  trackPageview,
} from "@/lib/analytics";

/**
 * PostHog loader + pageview tracking.
 *
 * Rendered from the root layout. Nothing loads — not even the posthog-js
 * chunk — until the visitor accepts analytics, mirroring the site's fail-closed
 * pattern: a build without NEXT_PUBLIC_POSTHOG_KEY ships no analytics at all.
 *
 * Two details worth keeping:
 *  - `capture_pageview` is disabled in src/lib/analytics.ts and the route
 *    effect below is the single source of pageviews. That keeps Next.js client
 *    navigations (the [lang] routes) from double-firing and lets each pageview
 *    carry a sanitized campaign query string instead of the raw URL.
 *  - Consent changes are pushed into the SDK (`opt_in`/`opt_out` + `reset`), so
 *    revoking in the footer stops capture immediately rather than at the next
 *    page load.
 */
export function PostHogAnalytics({ locale }: { locale: string }) {
  const pathname = usePathname();
  const [analyticsAllowed, setAnalyticsAllowed] = useState(false);

  useEffect(() => {
    if (!POSTHOG_KEY) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- synchronize initial state from the persisted consent choice.
    setAnalyticsAllowed((current) => current || hasAnalyticsConsent());

    const onConsentChange = (event: Event) => {
      const granted = (event as CustomEvent<"granted" | "denied">).detail === "granted";
      applyAnalyticsConsent(granted);
      setAnalyticsAllowed(granted);
    };
    window.addEventListener(ANALYTICS_CONSENT_EVENT, onConsentChange);
    return () => window.removeEventListener(ANALYTICS_CONSENT_EVENT, onConsentChange);
  }, []);

  useEffect(() => {
    if (!POSTHOG_KEY || !analyticsAllowed) return;
    const currentUrl = new URL(window.location.href);
    const campaignValues = sanitizeCampaignAttribution(
      Object.fromEntries(currentUrl.searchParams.entries()),
    );
    const campaign = new URLSearchParams(campaignValues);
    const campaignQuery = campaign.toString();
    const pageLocation = `${currentUrl.origin}${pathname}${campaignQuery ? `?${campaignQuery}` : ""}`;
    trackPageview({
      pathname,
      pageLocation,
      title: document.title,
      locale,
    });
  }, [analyticsAllowed, pathname, locale]);

  return null;
}
