"use client";

import Link from "next/link";
import { useEffect, useRef, type HTMLAttributes, type ReactNode } from "react";
import { trackPromotionSelect, trackPromotionView } from "@/lib/analytics";
import { rememberPromotionExposure, type Promotion } from "@/lib/promotion";

/**
 * Promotion measurement primitives.
 *
 * `PromotionSurface` watches the element it renders and reports one
 * `view_promotion` per browser session once at least half of it has been on
 * screen for a full second — an impression means "a human had a chance to
 * read it", not "the HTML was rendered". That matters because the flash-sale
 * strip is server-rendered into an ISR-cached page: the server cannot count
 * impressions, and counting renders would count bots.
 *
 * `PromotionLink` reports the click and, only on a click, records the
 * promotion in localStorage. Exposure is deliberately *not* recorded on
 * impression: a strip at the top of the homepage is seen by almost every
 * visitor, so view-through attribution would claim nearly every order. Click
 * attribution is the honest baseline; the holdout experiment (see
 * PLAN_MONITORING.md) is what measures view-through and incremental effect.
 */

const SEEN_PREFIX = "epic.promotion.seen";
const MIN_VISIBLE_MS = 1000;

function seenKey(promotion: Promotion): string {
  return `${SEEN_PREFIX}.${promotion.id}`;
}

function hasSeenThisSession(promotion: Promotion): boolean {
  try {
    return window.sessionStorage.getItem(seenKey(promotion)) === "1";
  } catch {
    return false;
  }
}

function markSeenThisSession(promotion: Promotion): void {
  try {
    window.sessionStorage.setItem(seenKey(promotion), "1");
  } catch {
    // Storage disabled: the worst case is a duplicate impression event.
  }
}

/** One `view_promotion` per browser session per promotion. */
export function trackPromotionViewOnce(promotion: Promotion): boolean {
  if (hasSeenThisSession(promotion)) return false;
  if (!trackPromotionView(promotion)) return false;
  markSeenThisSession(promotion);
  return true;
}

export function PromotionSurface({
  promotion,
  children,
  ...rest
}: { promotion: Promotion; children: ReactNode } & HTMLAttributes<HTMLDivElement>) {
  const ref = useRef<HTMLDivElement>(null);
  const { id, name, creative, slot } = promotion;

  useEffect(() => {
    const element = ref.current;
    const current: Promotion = { id, name, creative, slot };
    if (!element || hasSeenThisSession(current)) return;
    if (typeof IntersectionObserver === "undefined") {
      // Very old browsers: report the view when it is at least on screen.
      const rect = element.getBoundingClientRect();
      if (rect.top < window.innerHeight && rect.bottom > 0) {
        trackPromotionViewOnce(current);
      }
      return;
    }

    let timer: ReturnType<typeof setTimeout> | null = null;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && entry.intersectionRatio >= 0.5) {
          timer ??= setTimeout(() => {
            trackPromotionViewOnce(current);
            observer.disconnect();
          }, MIN_VISIBLE_MS);
        } else if (timer) {
          clearTimeout(timer);
          timer = null;
        }
      },
      { threshold: [0, 0.5, 1] },
    );
    observer.observe(element);

    return () => {
      if (timer) clearTimeout(timer);
      observer.disconnect();
    };
  }, [id, name, creative, slot]);

  return (
    <div ref={ref} {...rest}>
      {children}
    </div>
  );
}

export function PromotionLink({
  promotion,
  href,
  className,
  children,
}: {
  promotion: Promotion;
  href: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      className={className}
      onClick={() => {
        trackPromotionSelect(promotion);
        rememberPromotionExposure(promotion);
      }}
    >
      {children}
    </Link>
  );
}
