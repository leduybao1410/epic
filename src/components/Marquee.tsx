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
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-orange" />
          </span>
        ))}
      </div>
    </div>
  );
}
