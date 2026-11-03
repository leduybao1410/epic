import {
  PublicApiError,
  jsonResponse,
  preflightResponse,
  resolveLang,
  run,
  withMeta,
} from "@/lib/public-api/core";
import { getEventBySlug } from "@/lib/events";
import { eventDetail } from "@/lib/public-api/events";

export function OPTIONS() {
  return preflightResponse();
}

/** One published event, including its description, gallery and registration form. */
export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  return run(async () => {
    const lang = resolveLang(request);
    const { slug } = await params;
    // API reads are always live; only the pages use the 300 s ISR window.
    const event = await getEventBySlug(lang, decodeURIComponent(slug), { fresh: true });
    if (!event) {
      throw new PublicApiError(404, "event_not_found", "This event could not be found.");
    }
    return jsonResponse(withMeta({ event: eventDetail(event, lang) }, { lang }), { lang });
  }, request);
}
