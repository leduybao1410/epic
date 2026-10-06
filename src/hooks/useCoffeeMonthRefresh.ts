"use client";

import { useEffect, useState } from "react";
import { nextCoffeeMonthRefreshDelay } from "@/lib/coffee-month-campaign";

/** Refresh campaign UI and quotes at absolute boundaries and when a tab resumes. */
export function useCoffeeMonthRefresh(): number {
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const delay = nextCoffeeMonthRefreshDelay();
    const timer = delay === null
      ? null
      : window.setTimeout(
          () => setRevision((current) => current + 1),
          delay,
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
