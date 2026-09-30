import { resolveLang, run, PublicApiError, jsonResponse, withMeta, preflightResponse } from "@/lib/public-api/core";
import { searchSite, SITE_SEARCH_TYPES } from "@/lib/public-api/site-search";

export function OPTIONS() {
  return preflightResponse();
}

export async function GET(request: Request) {
  return run(async () => {
    const url = new URL(request.url);
    const query = url.searchParams.get("q") ?? "";
    if (!query.trim()) throw new PublicApiError(400, "missing_query", "A non-empty `q` query parameter is required.");
    const requestedTypes = url.searchParams.getAll("type").flatMap((value) => value.split(",")).filter(Boolean);
    const limit = Number(url.searchParams.get("limit") ?? 5);
    const offset = Number(url.searchParams.get("offset") ?? 0);
    if (!Number.isInteger(limit) || !Number.isInteger(offset) || offset < 0) throw new PublicApiError(400, "invalid_pagination", "limit and offset must be whole numbers; offset cannot be negative.");
    const result = await searchSite({ query, types: requestedTypes.length ? requestedTypes : SITE_SEARCH_TYPES.slice(), lang: resolveLang(request), limit, offset });
    return jsonResponse(withMeta(result.results, {
      lang: result.lang, total: result.total, limit: result.limit, offset: result.offset,
      hasMore: result.hasMore, nextOffset: result.nextOffset, failedSources: result.failedSources,
      query: result.query, apiVersion: "1",
    }), { lang: result.lang });
  }, request);
}
