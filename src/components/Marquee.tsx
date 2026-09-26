import type { CSSProperties } from "react";

/**
 * Endless horizontal ticker — the site's signature band (hero strip, chapter
 * rule). Two identical copies of `items` are laid side by side and the track
 * is translated -50%, so the loop is seamless with no JS and no layout shift.
 *
 * The duplicate copy is `aria-hidden`, so a screen reader hears the list once;
 * the whole device pauses on hover and stops entirely under reduced motion
 * (see `.marquee-track` in globals.css). Renders nothing for an empty list
 * rather than an empty band.
 */
export function Marquee({
  items,
  className = "",
  durationSeconds = 42,
}: {
  items: string[];
  className?: string;
  /** Seconds for one full loop — lower is faster. */
  durationSeconds?: number;
}) {
  if (items.length === 0) return null;
  const loop = [...items, ...items];

  return (
    <div className={`marquee overflow-hidden ${className}`} aria-hidden="true">
      <div
        className="marquee-track flex w-max items-center"
        style={{ "--marquee-duration": `${durationSeconds}s` } as CSSProperties}
      >
        {loop.map((item, i) => (
          <span
            key={`${item}-${i}`}
            className="flex shrink-0 items-center gap-5 pr-5 whitespace-nowrap md:gap-8 md:pr-8"
          >
            {item}
            {/* A coffee-bean mark, deliberately not a dot — the origin strings
                already contain a middle dot ("CẦU ĐẤT · NATURAL"), so a dot
                separator would read as part of the data. */}
            <svg
              viewBox="0 0 24 24"
              width="12"
              height="12"
              fill="none"
              aria-hidden="true"
              className="shrink-0 text-orange"
            >
              <ellipse
                cx="12"
                cy="12"
                rx="6.5"
                ry="9"
                transform="rotate(25 12 12)"
                stroke="currentColor"
                strokeWidth="2.4"
              />
            </svg>
          </span>
        ))}
      </div>
    </div>
  );
}
