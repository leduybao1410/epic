import type { Metadata } from "next";
import Link from "next/link";
import { getEventLists } from "@/lib/events";
import { eventContentIsFallback } from "@/lib/events-shared";
import { getTranslations, t } from "@/i18n/locales";
import { localizePath } from "@/i18n/paths";
import type { Locale } from "@/i18n/types";
import { EventCard } from "@/components/EventCard";
import {
  absoluteUrl,
  buildAlternatesForLocales,
  buildOpenGraph,
  buildTwitter,
  toJsonLdScript,
} from "@/lib/seo";

export const revalidate = 300;

/** Event copy exists in Vietnamese and English only; other international
 *  locales serve the English copy, so they must not advertise themselves as
 *  separate translations. */
const CONTENT_LOCALES: Locale[] = ["vi", "en"];

export async function generateMetadata({ params }: { params: Promise<{ lang: Locale }> }): Promise<Metadata> {
  const { lang } = await params;
  const dict = getTranslations(lang);
  const title = t(dict, "meta.events.title", t(dict, "events.title"));
  const description = t(dict, "events.body");
  const fallback = eventContentIsFallback(lang);
  return {
    title,
    description,
    alternates: buildAlternatesForLocales("/events", lang, CONTENT_LOCALES, "en"),
    ...(fallback ? { robots: { index: false, follow: true } } : {}),
    openGraph: buildOpenGraph({ title, description, pathname: "/events", lang: fallback ? "en" : lang }),
    twitter: buildTwitter({ title, description }),
  };
}

export default async function EventsPage({ params }: { params: Promise<{ lang: Locale }> }) {
  const { lang } = await params;
  const dict = getTranslations(lang);
  const tt = (key: string, fallback?: string) => t(dict, key, fallback);
  const path = (href: string) => localizePath(href, lang);
  const { upcoming, past } = await getEventLists(lang);
  const events = [...upcoming, ...past];
  const eventsUrl = absoluteUrl(path("/events"));

  const listJsonLd = events.length
    ? {
        "@context": "https://schema.org",
        "@type": "ItemList",
        "@id": `${eventsUrl}#events`,
        name: tt("events.title"),
        url: eventsUrl,
        inLanguage: lang,
        numberOfItems: events.length,
        itemListElement: events.map((event, index) => ({
          "@type": "ListItem",
          position: index + 1,
          url: absoluteUrl(path(`/events/${event.slug}`)),
          name: event.title,
        })),
      }
    : null;

  return (
    <div>
      {listJsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: toJsonLdScript(listJsonLd) }} />}

      <div className="px-5 pt-10 pb-8 md:px-14">
        <div className="font-mono text-[11px] tracking-[0.12em] text-orange-dark uppercase">{tt("events.eyebrow")}</div>
        <h1 className="mt-3 max-w-[820px] font-display text-[46px] leading-[1.08] font-normal">{tt("events.title")}</h1>
        <p className="mt-4 max-w-[620px] text-[16px] leading-[1.7] text-body-muted">{tt("events.body")}</p>
      </div>

      {events.length === 0 ? (
        <div className="mx-5 mb-20 rounded-2xl border border-border bg-alt/50 px-6 py-14 text-center md:mx-14">
          <p className="font-display text-[24px]">{tt("events.empty")}</p>
        </div>
      ) : (
        <div className="mx-auto max-w-[1180px] px-5 pb-20 md:px-14">
          {upcoming.length > 0 && (
            <section aria-labelledby="events-upcoming">
              <h2
                id="events-upcoming"
                className="mb-6 border-b border-border pb-3 font-mono text-[11px] tracking-[0.14em] text-muted uppercase"
              >
                {tt("events.upcoming")}
              </h2>
              <div className="grid grid-cols-1 gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
                {upcoming.map((event) => (
                  <EventCard key={event.id} event={event} lang={lang} dict={dict} t={t} />
                ))}
              </div>
            </section>
          )}

          {past.length > 0 && (
            <section aria-labelledby="events-past" className={upcoming.length ? "mt-20" : ""}>
              <h2
                id="events-past"
                className="mb-6 border-b border-border pb-3 font-mono text-[11px] tracking-[0.14em] text-muted uppercase"
              >
                {tt("events.past")}
              </h2>
              <div className="grid grid-cols-1 gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
                {past.map((event) => (
                  <EventCard key={event.id} event={event} lang={lang} dict={dict} t={t} />
                ))}
              </div>
            </section>
          )}

          <p className="mt-16 font-mono text-[11px] tracking-[0.08em] text-muted">
            <Link href={path("/news")} className="underline underline-offset-4 hover:text-orange">
              {tt("news.title")}
            </Link>
          </p>
        </div>
      )}
    </div>
  );
}
