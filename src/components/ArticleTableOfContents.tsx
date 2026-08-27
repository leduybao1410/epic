"use client";

import { useEffect, useState } from "react";
import type { TocItem } from "@/lib/toc";
import { useI18n } from "@/i18n/use-locale";

/**
 * "Mục lục" / "In this article" rail for a news article page — sits above
 * the "Related posts"/"Related coffee" sections in NewsSidebar's sticky
 * aside (see news/[slug]/page.tsx). Only rendered when the post's bodyHtml
 * actually had h2/h3 headings (see buildTableOfContents() in
 * src/lib/toc.ts, which also stamps the matching `id`s into the article
 * HTML that this component links to).
 *
 * Highlights whichever heading is currently at the top of the viewport via
 * IntersectionObserver rather than scroll-position math — cheaper, and
 * naturally handles headings of any size. The `-90px 0px -60%` rootMargin
 * (top offset roughly matching the sticky nav + some breathing room, bottom
 * cut down to the top 40% of the viewport) means a heading is only counted
 * "active" once it's crossed near the top of the screen, not merely visible
 * somewhere in a tall viewport.
 *
 * Clicking an entry smooth-scrolls to its heading (respecting
 * `prefers-reduced-motion`) instead of the browser's default instant jump,
 * and marks that item active immediately rather than waiting for the
 * IntersectionObserver to catch up mid-scroll. `scrollIntoView` honors each
 * heading's `scroll-mt-28` (set in news/[slug]/page.tsx) automatically, so
 * it lands clear of the sticky NavBar without any manual offset math here.
 */
export function ArticleTableOfContents({ items }: { items: TocItem[] }) {
  const { t } = useI18n();
  const [activeId, setActiveId] = useState<string | null>(null);

  function handleClick(event: React.MouseEvent<HTMLAnchorElement>, id: string) {
    const target = document.getElementById(id);
    if (!target) return; // no matching heading — let the browser's default hash jump handle it

    event.preventDefault();
    setActiveId(id);
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({ behavior: prefersReducedMotion ? "auto" : "smooth", block: "start" });
    // replaceState (not pushState/a real navigation) so clicking around the
    // TOC doesn't fill up browser history with one entry per heading.
    history.replaceState(null, "", `#${id}`);
  }
  // `items` come from server-rendered post data — one array per article
  // page load, not something that changes while mounted — so it's safe to
  // depend on directly rather than stashing it in a ref.
  useEffect(() => {
    const headings = items
      .map((item) => document.getElementById(item.id))
      .filter((el): el is HTMLElement => el !== null);
    if (headings.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setActiveId(entry.target.id);
          }
        }
      },
      { rootMargin: "-90px 0px -60% 0px", threshold: 0 },
    );
    headings.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [items]);

  if (items.length === 0) return null;

  return (
    <nav aria-label={t("news.toc.title", "In this article")}>
      <h2 className="mb-5 font-mono text-[12px] tracking-[0.12em] text-body-muted uppercase">
        {t("news.toc.title", "In this article")}
      </h2>
      <ol className="space-y-[10px] border-l border-border">
        {items.map((item) => (
          <li key={item.id} className={item.level === 3 ? "pl-7" : "pl-4"}>
            <a
              href={`#${item.id}`}
              onClick={(event) => handleClick(event, item.id)}
              className={`-ml-px block border-l-[1.5px] pl-4 text-[13px] leading-[1.4] transition-colors ${
                activeId === item.id
                  ? "border-orange text-orange"
                  : "border-transparent text-body-muted hover:text-body"
              }`}
            >
              {item.text}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
