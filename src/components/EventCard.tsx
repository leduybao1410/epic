import Link from "next/link";
import { CmsImage } from "@/components/CmsImage";
import { localizePath } from "@/i18n/paths";
import type { Locale } from "@/i18n/types";
import { formatEventSchedule, type EventItem } from "@/lib/events-shared";

/**
 * Event card — same card family as NewsCard/HomeProductCard (rounded image
 * area, mono eyebrow, display title) so the calendar reads as part of the
 * site. Server component: the page resolves the dictionary and passes it in.
 */
export function EventCard({
  event,
  lang,
  dict,
  t,
}: {
  event: EventItem;
  lang: Locale;
  dict: unknown;
  t: (dict: unknown, key: string, fallback?: string) => string;
}) {
  const schedule = formatEventSchedule(event.starts_at, event.ends_at, lang);
  const seatText = event.capacity === null
    ? t(dict, "events.seats.unlimited")
    : event.stats?.remaining && event.stats.remaining > 0
      ? `${event.stats.remaining}/${event.capacity} ${t(dict, "events.seats.remaining")}`
      : `${t(dict, "events.seats.full")} · ${event.stats?.waitlisted ?? 0} ${t(dict, "events.seats.waitlist")}`;

  const isEnded = event.state === "ended";

  return (
    <Link href={localizePath(`/events/${event.slug}`, lang)} className="group block">
      <div className="relative flex aspect-square items-center justify-center overflow-hidden rounded-2xl bg-alt font-sans text-[13px] text-muted">
        {event.cover_url ? (
          <CmsImage
            src={event.cover_url}
            alt={event.title}
            sizes="(min-width: 1024px) 30vw, (min-width: 640px) 45vw, 92vw"
            className="h-full w-full object-contain transition-transform duration-300 group-hover:scale-[1.02]"
          />
        ) : (
          <span>[ {event.title} ]</span>
        )}
        <span
          className={`absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-sans text-[12px] leading-none font-semibold shadow-soft ${
            isEnded
              ? "border border-kraft/25 bg-ink/82 text-kraft/90 backdrop-blur-sm"
              : "bg-orange text-white"
          }`}
        >
          {!isEnded && (
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-white/95" />
          )}
          {t(dict, `events.state.${event.state}`)}
        </span>
      </div>
      <div className="mt-4 font-sans text-[13px] font-medium tabular-nums text-orange-dark">{schedule}</div>
      <div className="mt-1 mb-1.5 font-display text-[24px] leading-[1.15] transition-colors group-hover:text-orange">
        {event.title}
      </div>
      <div className="mb-3 min-h-[42px] text-[14px] leading-[1.55] text-body-muted">{event.summary}</div>
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-sans text-[13px] tabular-nums text-body-muted">
        {event.location_name && <span>{event.location_name}</span>}
        <span>·</span>
        <span>{seatText}</span>
      </div>
    </Link>
  );
}
