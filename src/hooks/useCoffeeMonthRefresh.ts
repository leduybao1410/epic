"use client";

import { useEffect, useState } from "react";
import { COFFEE_MONTH_ENDS_AT, COFFEE_MONTH_STARTS_AT } from "@/lib/coffee-month-campaign";

/** Refresh campaign UI and quotes at absolute boundaries and when a tab resumes. */
export function useCoffeeMonthRefresh(): number {
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const now = Date.now();
    const nextBoundary = now < COFFEE_MONTH_STARTS_AT
      ? COFFEE_MONTH_STARTS_AT
      : now < COFFEE_MONTH_ENDS_AT
        ? COFFEE_MONTH_ENDS_AT
        : null;
    const timer = nextBoundary === null
      ? null
      : window.setTimeout(
          () => setRevision((current) => current + 1),
          Math.max(0, nextBoundary - now + 25),
        );
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") setRevision((current) => current + 1);
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [revision]);

  return revision;
}
