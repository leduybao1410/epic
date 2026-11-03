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

  return (
    <Link href={localizePath(`/events/${event.slug}`, lang)} className="group block">
      <div className="relative flex aspect-square items-center justify-center overflow-hidden rounded-2xl bg-alt font-mono text-[12px] text-muted">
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
        <span className="absolute top-3 left-3 rounded-full border border-kraft/60 bg-kraft/90 px-[9px] py-1 text-[10px] tracking-[0.1em] text-ink uppercase backdrop-blur-sm">
          {t(dict, `events.state.${event.state}`)}
        </span>
      </div>
      <div className="mt-4 font-mono text-[11px] tracking-[0.12em] text-orange-dark">{schedule}</div>
      <div className="mt-1 mb-1.5 font-display text-[24px] leading-[1.15] transition-colors group-hover:text-orange">
        {event.title}
      </div>
      <div className="mb-3 min-h-[42px] text-[14px] leading-[1.5] text-body-muted">{event.summary}</div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] tracking-[0.08em] text-muted">
        {event.location_name && <span>{event.location_name}</span>}
        <span>·</span>
        <span>{seatText}</span>
      </div>
    </Link>
  );
}
