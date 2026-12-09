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

      <div className="border-b border-border px-5 pt-10 pb-8 md:px-14 md:pt-12">
        <div className="eyebrow text-orange-dark">{tt("events.eyebrow")}</div>
        <h1 className="mt-3 max-w-[820px] font-display text-[clamp(2.25rem,5vw,3.25rem)] leading-[1.06] font-normal">
          {tt("events.title")}
        </h1>
        <p className="mt-3 max-w-[620px] text-[15px] leading-[1.65] text-body-muted md:text-[16px]">
          {tt("events.body")}
        </p>
      </div>

      {events.length === 0 ? (
        <div className="mx-5 my-12 rounded-2xl border border-border bg-alt/50 px-6 py-14 text-center md:mx-14">
          <p className="font-display text-[24px]">{tt("events.empty")}</p>
        </div>
      ) : (
        <div className="px-5 pt-10 pb-20 md:px-14">
          <div className="grid grid-cols-1 gap-12 lg:grid-cols-2 lg:gap-0">
            <section aria-labelledby="events-upcoming" className="lg:pr-12">
              <div className="mb-7 flex items-center justify-between gap-3 border-b border-border pb-4">
                <h2 id="events-upcoming" className="m-0">
                  <span className="inline-flex items-center gap-2 rounded-full bg-orange px-3.5 py-1.5 font-sans text-[13px] leading-none font-semibold text-white shadow-soft">
                    <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-white/95" />
                    {tt("events.upcoming")}
                  </span>
                </h2>
                <span className="rounded-full bg-orange/12 px-2.5 py-1 font-sans text-[12px] leading-none font-semibold tabular-nums text-orange-dark">
                  {upcoming.length}
                </span>
              </div>
              {upcoming.length > 0 ? (
                <div
                  className={
                    upcoming.length === 1
                      ? "max-w-[440px]"
                      : "grid grid-cols-1 gap-x-7 gap-y-10 sm:grid-cols-2"
                  }
                >
                  {upcoming.map((event) => (
                    <EventCard key={event.id} event={event} lang={lang} dict={dict} t={t} />
                  ))}
                </div>
              ) : (
                <div className="rounded-2xl border border-border bg-alt/40 px-6 py-10 text-[15px] leading-[1.6] text-body-muted">
                  {tt("events.empty")}
                </div>
              )}
            </section>

            <section
              aria-labelledby="events-past"
              className="lg:border-l lg:border-border lg:pl-12"
            >
              <div className="mb-7 flex items-center justify-between gap-3 border-b border-border pb-4">
                <h2 id="events-past" className="m-0">
                  <span className="inline-flex items-center gap-2 rounded-full border border-border-strong bg-alt px-3.5 py-1.5 font-sans text-[13px] leading-none font-semibold text-body">
                    {tt("events.past")}
                  </span>
                </h2>
                <span className="rounded-full bg-alt px-2.5 py-1 font-sans text-[12px] leading-none font-medium tabular-nums text-body-muted">
                  {past.length}
                </span>
              </div>
              {past.length > 0 ? (
                <div
                  className={
                    past.length === 1
                      ? "max-w-[440px]"
                      : "grid grid-cols-1 gap-x-7 gap-y-10 sm:grid-cols-2"
                  }
                >
                  {past.map((event) => (
                    <EventCard key={event.id} event={event} lang={lang} dict={dict} t={t} />
                  ))}
                </div>
              ) : (
                <div className="rounded-2xl border border-border bg-alt/40 px-6 py-10 text-[15px] leading-[1.6] text-body-muted">
                  {tt("events.empty")}
                </div>
              )}
            </section>
          </div>

          <p className="mt-16 border-t border-border pt-6 font-mono text-[11px] tracking-[0.08em] text-muted">
            <Link href={path("/news")} className="underline underline-offset-4 hover:text-orange">
              {tt("news.title")}
            </Link>
          </p>
        </div>
      )}
    </div>
  );
}
