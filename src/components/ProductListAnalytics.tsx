"use client";

import { useEffect, useRef } from "react";
import type { Bean } from "@/lib/data";
import { beanToGaItem, trackViewItemList } from "@/lib/analytics";

/**
 * Renders nothing — fires a GA4 view_item_list once for a server-rendered
 * product section (the homepage's Best sellers / Featured beans), whose own
 * page is a server component that can't call the client-only tracking helper.
 * Each rendered section gets its own instance, so each fires once.
 */
export function ProductListAnalytics({ beans, listName }: { beans: Bean[]; listName: string }) {
  const firedRef = useRef(false);

  useEffect(() => {
    if (beans.length === 0 || firedRef.current) return;
    firedRef.current = true;
    trackViewItemList(beans.map((b) => beanToGaItem(b)), listName);
  }, [beans, listName]);

  return null;
}
