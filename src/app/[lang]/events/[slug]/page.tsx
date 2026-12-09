import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getEventBySlug } from "@/lib/events";
import { eventContentIsFallback, formatEventSchedule, type EventItem } from "@/lib/events-shared";
import { getFeaturedProducts } from "@/lib/products";
import { getTranslations, t } from "@/i18n/locales";
import { localizePath } from "@/i18n/paths";
import type { Locale } from "@/i18n/types";
import { CmsImage } from "@/components/CmsImage";
import { EventGallery } from "@/components/EventGallery";
import { EventRegistrationForm } from "@/components/EventRegistrationForm";
import { HomeProductCard } from "@/components/HomeProductCard";
import {
  SITE_NAME,
  SITE_URL,
  absoluteUrl,
  buildAlternatesForLocales,
  buildOpenGraph,
  buildTwitter,
  toJsonLdScript,
} from "@/lib/seo";

export const revalidate = 300;

const CONTENT_LOCALES: Locale[] = ["vi", "en"];

function buildEventJsonLd(event: EventItem, lang: Locale) {
  const registerable = event.registration_open;
  const soldOut = event.capacity !== null && (event.stats?.remaining ?? 0) <= 0;
  return {
    "@context": "https://schema.org",
    "@type": "Event",
    name: event.title,
    description: event.summary || undefined,
    startDate: event.starts_at,
    endDate: event.ends_at,
    eventStatus: "https://schema.org/EventScheduled",
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    inLanguage: eventContentIsFallback(lang) ? "en" : lang,
    isAccessibleForFree: true,
    url: absoluteUrl(localizePath(`/events/${event.slug}`, lang)),
    ...(event.cover_url ? { image: [event.cover_url] } : {}),
    ...(event.location_name || event.location_address
      ? {
          location: {
            "@type": "Place",
            name: event.location_name || SITE_NAME,
            ...(event.location_address ? { address: event.location_address } : {}),
            ...(event.map_url ? { url: event.map_url } : {}),
          },
        }
      : {}),
    organizer: { "@type": "Organization", name: SITE_NAME, url: SITE_URL },
    ...(event.capacity !== null
      ? {
          offers: {
            "@type": "Offer",
            price: 0,
            priceCurrency: "VND",
            availability: registerable && !soldOut ? "https://schema.org/InStock" : "https://schema.org/SoldOut",
            url: absoluteUrl(localizePath(`/events/${event.slug}`, lang)),
          },
        }
      : {}),
  };
}

export async function generateMetadata({ params }: { params: Promise<{ lang: Locale; slug: string }> }): Promise<Metadata> {
  const { lang, slug } = await params;
  const dict = getTranslations(lang);
  const event = await getEventBySlug(lang, decodeURIComponent(slug));
  if (!event) return { title: t(dict, "events.title"), robots: { index: false, follow: true } };

  const pathname = `/events/${event.slug}`;
  const fallback = eventContentIsFallback(lang);
  return {
    title: event.title,
    description: event.summary,
    alternates: buildAlternatesForLocales(pathname, lang, CONTENT_LOCALES, "en"),
    ...(fallback ? { robots: { index: false, follow: true } } : {}),
    openGraph: buildOpenGraph({
      title: event.title,
      description: event.summary,
      pathname,
      lang: fallback ? "en" : lang,
      image: event.cover_url || undefined,
    }),
    twitter: buildTwitter({ title: event.title, description: event.summary, image: event.cover_url || undefined }),
  };
}

export default async function EventPage({ params }: { params: Promise<{ lang: Locale; slug: string }> }) {
  const { lang, slug } = await params;
  const dict = getTranslations(lang);
  const tt = (key: string, fallback?: string) => t(dict, key, fallback);
  const path = (href: string) => localizePath(href, lang);
  const event = await getEventBySlug(lang, decodeURIComponent(slug));
  if (!event) notFound();

  // Products sit below the event; the same curated set the homepage uses, so
  // an event page can send visitors straight into the shop without a CMS link.
  // Same curated set and card the homepage uses, four items in one row.
  const products = await getFeaturedProducts()
    .then((beans) => beans.slice(0, 4))
    .catch(() => []);

  const schedule = formatEventSchedule(event.starts_at, event.ends_at, lang);
  const seatText = event.capacity === null
    ? tt("events.seats.unlimited")
    : `${event.stats?.remaining ?? 0}/${event.capacity} ${tt("events.seats.remaining")}`;

  return (
    <div>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: toJsonLdScript(buildEventJsonLd(event, lang)) }} />

      <div className="mx-auto max-w-[1180px] px-5 pt-8 pb-24 md:px-14">
        <Link
          href={path("/events")}
          className="inline-flex items-center gap-2 font-mono text-[12px] tracking-[0.06em] text-body-muted uppercase transition-colors hover:text-orange"
        >
          {tt("events.backToEvents")}
        </Link>

        <header className="pt-6 pb-8">
          <div className="flex flex-wrap items-center gap-3">
            <span
              className={`inline-flex w-fit items-center gap-1.5 rounded-full px-3 py-1.5 font-sans text-[12px] leading-none font-semibold ${
                event.state === "ended"
                  ? "border border-border-strong bg-alt text-body"
                  : "bg-orange text-white shadow-soft"
              }`}
            >
              {event.state !== "ended" && (
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-white/95" />
              )}
              {tt(`events.state.${event.state}`)}
            </span>
            <span className="font-sans text-[13px] font-medium tabular-nums text-orange-dark">{schedule}</span>
          </div>
          <h1 className="mt-4 max-w-[820px] font-display text-[44px] leading-[1.08] font-normal">{event.title}</h1>
          <p className="mt-4 max-w-[680px] text-[17px] leading-[1.7] text-body-muted">{event.summary}</p>
        </header>

        {/* Thumbnail and content start on the same row, so the poster and the
            event details read as one block. The registration form sits directly
            below the description instead of in a separate sticky rail. */}
        <div className="grid grid-cols-1 gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)] lg:items-start">
          <figure className="relative m-0 flex aspect-square items-center justify-center overflow-hidden rounded-2xl bg-alt font-mono text-[12px] text-muted lg:sticky lg:top-24">
            {event.cover_url ? (
              <CmsImage
                src={event.cover_url}
                alt={event.title}
                sizes="(min-width: 1180px) 420px, (min-width: 1024px) 36vw, 92vw"
                className="h-full w-full object-contain"
                loading="eager"
              />
            ) : (
              <span>[ {event.title} ]</span>
            )}
          </figure>

          <div className="min-w-0">
            <dl className="mb-8 grid grid-cols-1 gap-x-10 gap-y-4 border-y border-border py-5 sm:grid-cols-2">
              <div>
                <dt className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">{tt("events.schedule")}</dt>
                <dd className="mt-1 text-[15px] leading-snug text-ink">{schedule}</dd>
              </div>
              {(event.location_name || event.location_address) && (
                <div>
                  <dt className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">{tt("events.location")}</dt>
                  <dd className="mt-1 text-[15px] leading-snug text-ink">
                    {event.location_name}
                    {event.location_address && <span className="block text-[13px] text-body-muted">{event.location_address}</span>}
                    {event.map_url && (
                      <a href={event.map_url} target="_blank" rel="noreferrer" className="mt-1 inline-block text-[13px] text-orange underline underline-offset-4">
                        {tt("events.openMap")}
                      </a>
                    )}
                  </dd>
                </div>
              )}
              <div>
                <dt className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">{tt("events.seatsLabel")}</dt>
                <dd className="mt-1 text-[15px] leading-snug text-ink">{seatText}</dd>
              </div>
            </dl>

            {event.description && (
              <div
                className="min-w-0 text-[16px] leading-[1.8] text-body [&_a]:text-orange [&_a]:underline [&_h2]:mt-8 [&_h2]:mb-3 [&_h2]:font-display [&_h2]:text-[26px] [&_h2]:font-normal [&_h3]:mt-6 [&_h3]:mb-2 [&_h3]:font-display [&_h3]:text-[20px] [&_h3]:font-normal [&_img]:my-6 [&_img]:rounded-2xl [&_li]:mb-2 [&_p]:mb-[18px] [&_ul]:mb-[18px] [&_ul]:list-disc [&_ul]:pl-6"
                dangerouslySetInnerHTML={{ __html: event.description }}
              />
            )}

            <div className="mt-10">
              {event.registration_enabled ? (
                <EventRegistrationForm event={event} />
              ) : (
                <div className="rounded-2xl border border-border bg-alt/60 p-6 text-[14px] text-body-muted">
                  {tt("events.registration.closed")}
                </div>
              )}
            </div>
          </div>
        </div>

        <EventGallery items={event.gallery} heading={tt("events.galleryHeading")} />

        {products.length > 0 && (
          <section aria-labelledby="event-products" className="mt-20 mb-4">
            <div className="mb-6 flex flex-wrap items-end justify-between gap-3 border-b border-border pb-3">
              <h2 id="event-products" className="font-mono text-[11px] tracking-[0.14em] text-muted uppercase">
                {tt("events.productsHeading")}
              </h2>
              <Link href={path("/coffee")} className="font-mono text-[11px] tracking-[0.08em] text-orange underline underline-offset-4">
                {tt("events.viewAllCoffee")}
              </Link>
            </div>
            <div className="grid grid-cols-1 gap-7 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
              {products.map((bean) => <HomeProductCard key={bean.id} bean={bean} listName="event_detail" clampTitle />)}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
