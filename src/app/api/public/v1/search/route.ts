import {
  PUBLIC_API_VERSION,
  PublicApiError,
  jsonResponse,
  preflightResponse,
  resolveLang,
  run,
  withMeta,
} from "@/lib/public-api/core";
import { queryCoffee } from "@/lib/public-api/queries";

export function OPTIONS() {
  return preflightResponse();
}

/**
 * Convenience search alias over /coffee — same filters, but `q` is required
 * and results are relevance-ranked (EN/VI synonym expansion, see
 * src/lib/public-api/synonyms.ts). This is the endpoint an answer engine
 * calls for "specialty coffee roaster" style queries.
 */
export async function GET(request: Request) {
  return run(async () => {
    const url = new URL(request.url);
    const lang = resolveLang(request);
    if (!url.searchParams.get("q")?.trim()) {
      throw new PublicApiError(
        400,
        "missing_query",
        "A non-empty `q` query parameter is required.",
      );
    }

    const result = await queryCoffee(url, lang, { defaultLimit: 10, maxLimit: 50 });

    return jsonResponse(
      withMeta(result.items, {
        lang,
        total: result.total,
        limit: result.limit,
        offset: result.offset,
        q: result.filters.q,
        apiVersion: PUBLIC_API_VERSION,
      }),
      { lang },
    );
  });
}
