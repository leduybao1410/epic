"use client";

import { useEffect } from "react";
import { ATTRIBUTION_STORAGE_KEY, sanitizeCampaignAttribution } from "@/lib/attribution";

export function AttributionCapture() {
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const incoming = sanitizeCampaignAttribution(Object.fromEntries(params.entries()));
    if (Object.keys(incoming).length === 0) return;
    try {
      window.localStorage.setItem(ATTRIBUTION_STORAGE_KEY, JSON.stringify(incoming));
    } catch {
      // Storage may be disabled; checkout still works without attribution.
    }
  }, []);

  return null;
}
