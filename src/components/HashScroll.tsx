"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

/**
 * Scrolls to the element named by `location.hash` after mount and on every
 * `hashchange`. Native browser hash-jumping already works on a fresh document
 * load, but Next.js App Router renders client-side and hydrates *after* the
 * browser's first jump, so the target can end up mispositioned (fonts/scripts
 * landing late) or the jump can be lost entirely on a client-side navigation.
 * Re-running it here makes deep links reliable — e.g. the QR code printed on
 * the wholesale leaflet, which points at `/vi/contact#tu-van-truc-tiep` so a
 * scan lands directly on the enquiry form.
 *
 * `scrollIntoView` honors the target's `scroll-margin-top`, so the sticky
 * NavBar offset is set once in CSS (`scroll-mt-24`) rather than hard-coded here.
 * Runs in a rAF so the target exists and has its final layout before we scroll.
 */
export function HashScroll() {
  const pathname = usePathname();

  useEffect(() => {
    const scrollToHash = () => {
      const id = decodeURIComponent(window.location.hash.replace(/^#/, ""));
      if (!id) return;
      document.getElementById(id)?.scrollIntoView({ block: "start" });
    };

    const raf = requestAnimationFrame(scrollToHash);
    window.addEventListener("hashchange", scrollToHash);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("hashchange", scrollToHash);
    };
  }, [pathname]);

  return null;
}
