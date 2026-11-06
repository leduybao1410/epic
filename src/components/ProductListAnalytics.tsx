"use client";

import { useEffect, useMemo, useRef } from "react";
import { usePathname } from "next/navigation";
import type { Bean } from "@/lib/data";
import { ANALYTICS_CONSENT_EVENT, beanToGaItem, trackViewItemList } from "@/lib/analytics";

/** Measures a product list once it reaches the viewport and only after consent. */
export function ProductListAnalytics({ beans, listName }: { beans: Bean[]; listName: string }) {
  const pathname = usePathname();
  const markerRef = useRef<HTMLSpanElement>(null);
  const visibleRef = useRef(false);
  const sentKeysRef = useRef(new Set<string>());
  const signature = useMemo(
    () => beans.map((bean) => `${bean.id}:${bean.slug}`).join(","),
    [beans],
  );
  const key = `${pathname}|${listName}|${signature}`;

  useEffect(() => {
    const marker = markerRef.current;
    if (!marker || beans.length === 0) return;

    const maybeTrack = () => {
      if (!visibleRef.current || sentKeysRef.current.has(key)) return;
      if (trackViewItemList(beans.map((bean) => beanToGaItem(bean)), listName)) {
        sentKeysRef.current.add(key);
      }
    };
    const onConsentChange = (event: Event) => {
      if ((event as CustomEvent<"granted" | "denied">).detail === "granted") maybeTrack();
    };
    window.addEventListener(ANALYTICS_CONSENT_EVENT, onConsentChange);

    const observer = typeof IntersectionObserver === "undefined"
      ? null
      : new IntersectionObserver(([entry]) => {
          if (entry.isIntersecting) {
            visibleRef.current = true;
            maybeTrack();
          }
        }, { threshold: 0.01 });
    if (observer) observer.observe(marker);
    else {
      const rect = marker.getBoundingClientRect();
      visibleRef.current = rect.top < window.innerHeight && rect.bottom >= 0;
      maybeTrack();
    }

    return () => {
      observer?.disconnect();
      window.removeEventListener(ANALYTICS_CONSENT_EVENT, onConsentChange);
    };
  }, [beans, key, listName]);

  return <span ref={markerRef} aria-hidden="true" className="block h-px w-px" />;
}
