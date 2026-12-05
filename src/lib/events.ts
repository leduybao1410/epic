import "server-only";
import { observedFetch } from "@/lib/wordpress-traffic";
import type { Locale } from "@/i18n/types";
import {
  resolveEventContentLocale,
  type EventBundle,
  type EventItem,
} from "@/lib/events-shared";

/**
 * Server-side source for administrator-managed events.
 *
 * Mirrors `support-faq-source.ts`: the compiled bundle is fetched from the
 * companion WordPress plugin with the shared agent secret
 * (`EPIC_AGENT_SHARED_SECRET`, the same value the guard and FAQ modules use),
 * cached per locale, and ISR revalidated every 300 s on the pages. Any fetch
 * failure returns null so the page renders an empty state instead of failing.
 *
 * `EVENTS_SOURCE=static` is a kill switch: it makes the storefront behave as
 * if no events exist without touching the deployment.
 */
const CACHE_TTL_MS = 60_000;
const REQUEST_TIMEOUT_MS = 3000;
const ISR_SECONDS = 300;

const cache = new Map<string, { bundle: EventBundle; at: number }>();

function config() {
  if (process.env.EVENTS_SOURCE?.trim() === "static") return null;
  const root = process.env.WC_URL?.replace(/\/$/, "");
  const secret = process.env.EPIC_AGENT_SHARED_SECRET;
  return root && secret ? { root, secret } : null;
}

export function eventSourceEnabled(): boolean {
  return Boolean(config());
}

export async function loadEventBundle(lang: string, options: { fresh?: boolean } = {}): Promise<EventBundle | null> {
  const conf = config();
  if (!conf) return null;
  const apiLang = resolveEventContentLocale(lang);
  const cached = cache.get(apiLang);
  if (!options.fresh && cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.bundle;

  try {
    const headers: Record<string, string> = { "X-Epic-Secret": conf.secret, Accept: "application/json" };
    if (cached && options.fresh) headers["If-None-Match"] = `"${cached.bundle.version}"`;
    const response = await observedFetch(`${conf.root}/wp-json/epic-events/v1/events?lang=${apiLang}`, {
      headers,
      ...(options.fresh ? { cache: "no-store" as RequestCache } : { next: { revalidate: ISR_SECONDS } }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (response.status === 304) return cached?.bundle ?? null;
    if (!response.ok) return cached?.bundle ?? null;
    const bundle = (await response.json()) as EventBundle;
    if (!bundle || !Array.isArray(bundle.items)) return cached?.bundle ?? null;
    cache.set(apiLang, { bundle, at: Date.now() });
    return bundle;
  } catch {
    return cached?.bundle ?? null;
  }
}

function splitEvents(bundle: EventBundle): { upcoming: EventItem[]; past: EventItem[] } {
  const byId = new Map(bundle.items.map((item) => [item.id, item]));
  const upcoming = (bundle.upcoming_ids ?? []).map((id) => byId.get(id)).filter((item): item is EventItem => Boolean(item));
  const past = (bundle.past_ids ?? []).map((id) => byId.get(id)).filter((item): item is EventItem => Boolean(item));
  if (upcoming.length + past.length === bundle.items.length) {
    return { upcoming, past: past.reverse() };
  }
  return {
    upcoming: bundle.items.filter((item) => item.state !== "ended"),
    past: bundle.items.filter((item) => item.state === "ended").reverse(),
  };
}

export async function getEventLists(lang: Locale | string, options: { fresh?: boolean } = {}): Promise<{
  upcoming: EventItem[];
  past: EventItem[];
  version: string;
  generatedAt: string | null;
}> {
  const bundle = await loadEventBundle(lang, options);
  if (!bundle) return { upcoming: [], past: [], version: "", generatedAt: null };
  const { upcoming, past } = splitEvents(bundle);
  return { upcoming, past, version: bundle.version, generatedAt: bundle.generated_at };
}

export async function getEventBySlug(lang: Locale | string, slug: string, options: { fresh?: boolean } = {}): Promise<EventItem | null> {
  const bundle = await loadEventBundle(lang, options);
  const fromBundle = bundle?.items.find((item) => item.slug === slug);
  if (fromBundle) return fromBundle;

  // Truncated bundles can drop older events; ask the plugin for the single
  // record so an existing URL never 404s just because the list was capped.
  const conf = config();
  if (!conf) return null;
  const apiLang = resolveEventContentLocale(lang);
  try {
    const response = await observedFetch(`${conf.root}/wp-json/epic-events/v1/events/${encodeURIComponent(slug)}?lang=${apiLang}`, {
      headers: { "X-Epic-Secret": conf.secret, Accept: "application/json" },
      ...(options.fresh ? { cache: "no-store" as RequestCache } : { next: { revalidate: ISR_SECONDS } }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    const event = (await response.json()) as EventItem;
    return event && event.slug ? event : null;
  } catch {
    return null;
  }
}

/** Locales that actually have an event page (used for hreflang and the sitemap). */
export function eventLocaleAvailable(lang: string): boolean {
  return resolveEventContentLocale(lang) === lang;
}
