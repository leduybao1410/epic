import {
  jsonResponse,
  preflightResponse,
  resolveLang,
  run,
  withMeta,
} from "@/lib/public-api/core";
import { getEventLists } from "@/lib/events";
import { eventSummary } from "@/lib/public-api/events";

export function OPTIONS() {
  return preflightResponse();
}

/**
 * Published events as data — the same records the /events pages render, with
 * the schedule, location, cover and seat counts. `status` narrows the list to
 * `upcoming`, `past` or `all` (default). Read-only, unauthenticated.
 */
export async function GET(request: Request) {
  return run(async () => {
    const lang = resolveLang(request);
    const status = new URL(request.url).searchParams.get("status")?.toLowerCase() ?? "all";
    // API reads are always live; only the pages use the 300 s ISR window.
    const { upcoming, past, version, generatedAt } = await getEventLists(lang, { fresh: true });
    const items = status === "upcoming" ? upcoming : status === "past" ? past : [...upcoming, ...past];
    return jsonResponse(
      withMeta(
        {
          version,
          generated_at: generatedAt,
          items: items.map((event) => eventSummary(event, lang)),
        },
        { lang },
      ),
      { lang },
    );
  }, request);
}
