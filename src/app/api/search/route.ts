import { NextResponse } from "next/server";
import { DEFAULT_LOCALE, isSupportedLocale } from "@/i18n/paths";
import type { Locale } from "@/i18n/types";
import { getClientIp } from "@/lib/public-api/core";
import { normalizeSearchText } from "@/lib/public-api/search-ranking";
import { searchSite } from "@/lib/public-api/site-search";
import { mergeHeaderResults } from "@/lib/header-search";

/**
 * Backing endpoint for the header's site search (src/components/SiteSearch.tsx).
 *
 * This is deliberately NOT the public `/api/public/v1/site-search` route:
 *  - that one runs through the agent rate-limit guard, so a visitor typing
 *    would spend the same budget real API clients get;
 *  - it returns absolute `www` URLs and the bot-facing `{data, meta}`
 *    envelope, neither of which the in-app dialog needs;
 *  - it can return store/service/FAQ documents that make a small dropdown
 *    noisy. The header only needs what a shopper actually looks for.
 *
 * Results are cached in-process for a minute per (language, query). Nothing
 * price-like is returned, so a 60s cache can't show stale prices — and it
 * keeps a popular query from re-reading WooCommerce for every visitor.
 */

const HEADER_SEARCH_TYPES = ["coffee", "news", "menu"] as const;
const RESULT_LIMIT = 8;
const MIN_QUERY_LENGTH = 2;
const MAX_QUERY_LENGTH = 120;
const CACHE_TTL_MS = 60_000;
const CACHE_MAX_ENTRIES = 300;

type SearchResult = {
  id: string;
  type: string;
  title: string;
  snippet: string;
  path: string;
};

type SearchPayload = {
  query: string;
  lang: Locale;
  total: number;
  results: SearchResult[];
  failedSources: string[];
};

const cache = new Map<string, { storedAt: number; payload: SearchPayload }>();

/** Per-IP budget, in-process only. The UI already debounces and requires two
 *  characters, so this only guards against someone hitting the endpoint
 *  directly to burn WooCommerce reads. Deliberately generous: a whole office
 *  behind one NAT still fits well inside it. */
const RATE_WINDOW_MS = 10_000;
const RATE_MAX_REQUESTS = 30;
const rateHits = new Map<string, { windowStart: number; count: number }>();

function isRateLimited(key: string): boolean {
  const now = Date.now();
  const entry = rateHits.get(key);
  if (!entry || now - entry.windowStart > RATE_WINDOW_MS) {
    if (rateHits.size > 2_000) {
      for (const [ip, value] of rateHits) {
        if (now - value.windowStart > RATE_WINDOW_MS) rateHits.delete(ip);
      }
    }
    rateHits.set(key, { windowStart: now, count: 1 });
    return false;
  }
  entry.count += 1;
  return entry.count > RATE_MAX_REQUESTS;
}

function readCache(key: string): SearchPayload | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.storedAt > CACHE_TTL_MS) {
    cache.delete(key);
    return null;
  }
  return entry.payload;
}

function writeCache(key: string, payload: SearchPayload) {
  if (cache.size >= CACHE_MAX_ENTRIES) {
    // Map preserves insertion order, so the oldest key is simply the first.
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, { storedAt: Date.now(), payload });
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const query = (url.searchParams.get("q") ?? "").trim().slice(0, MAX_QUERY_LENGTH);

  const rawLang = (url.searchParams.get("lang") ?? "").toLowerCase();
  const lang: Locale = isSupportedLocale(rawLang) ? rawLang : DEFAULT_LOCALE;

  if (isRateLimited(getClientIp(request) ?? "unknown")) {
    return NextResponse.json(
      { error: "Too many searches. Please slow down.", code: "rate_limited" },
      {
        status: 429,
        headers: { "Cache-Control": "no-store", "Retry-After": String(RATE_WINDOW_MS / 1000) },
      },
    );
  }

  if (query.length < MIN_QUERY_LENGTH) {
    return NextResponse.json(
      { query, lang, total: 0, results: [], failedSources: [] } satisfies SearchPayload,
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  const key = `${lang}|${normalizeSearchText(query)}`;
  const cached = readCache(key);
  if (cached) {
    return NextResponse.json(
      { ...cached, query },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    // One query per corpus, in the dialog's display order. Ranking each type
    // separately is what keeps a coffee keyword from being buried by journal
    // articles that happen to mention it — mergeHeaderResults then applies the
    // per-type quotas (coffee first) to the window.
    const settled = await Promise.all(
      HEADER_SEARCH_TYPES.map(async (type) => {
        try {
          const found = await searchSite({
            query,
            types: [type],
            lang,
            limit: RESULT_LIMIT,
            // Typing in the dialog is incremental: "robust" should already
            // surface Robusta. The public API keeps strict whole-word matching.
            prefix: true,
          });
          return { type, found };
        } catch (error) {
          console.error(`[search] ${type} failed`, error);
          return { type, found: null };
        }
      }),
    );

    if (settled.every((source) => source.found === null)) {
      throw new Error("all search sources failed");
    }

    const results = mergeHeaderResults(
      settled.map((source) => ({ type: source.type, results: source.found?.results ?? [] })),
      RESULT_LIMIT,
    ).map((result) => ({
      id: result.id,
      type: result.type,
      title: result.title,
      snippet: result.snippet,
      path: result.path,
    }));

    const payload: SearchPayload = {
      query,
      lang,
      total: settled.reduce((sum, source) => sum + (source.found?.total ?? 0), 0),
      results,
      failedSources: settled.filter((source) => source.found === null).map((source) => source.type),
    };
    writeCache(key, payload);
    return NextResponse.json(payload, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[search] failed", error);
    return NextResponse.json(
      { error: "Search is temporarily unavailable.", code: "search_unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "30" } },
    );
  }
}
