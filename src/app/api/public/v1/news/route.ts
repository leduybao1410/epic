import {
  PUBLIC_API_VERSION,
  jsonResponse,
  preflightResponse,
  resolveLang,
  run,
  withMeta,
} from "@/lib/public-api/core";
import { queryNews } from "@/lib/public-api/queries";

export function OPTIONS() {
  return preflightResponse();
}

/**
 * Journal index — live posts from WordPress as JSON, with keyword (`q`) and
 * `category` filters and pagination. Read-only, unauthenticated, localized.
 * Defaults to 50 per page so the whole journal (currently < 50 posts) comes
 * back in one call; `meta.total` still reports the true count.
 */
export async function GET(request: Request) {
  return run(async () => {
    const url = new URL(request.url);
    const lang = resolveLang(request);
    const result = await queryNews(url, lang, { defaultLimit: 50, maxLimit: 100 });

    return jsonResponse(
      withMeta(result.items, {
        lang,
        total: result.total,
        limit: result.limit,
        offset: result.offset,
        apiVersion: PUBLIC_API_VERSION,
        filters: result.filters,
      }),
      { lang },
    );
  }, request);
}
