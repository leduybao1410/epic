import {
  PUBLIC_API_VERSION,
  PublicApiError,
  jsonResponse,
  preflightResponse,
  resolveLang,
  run,
  withMeta,
} from "@/lib/public-api/core";
import { querySearch } from "@/lib/public-api/queries";

export function OPTIONS() {
  return preflightResponse();
}

/**
 * Convenience search alias over the catalog and the journal. `q` is required
 * and results are relevance-ranked for coffee (EN/VI synonym expansion, see
 * src/lib/public-api/synonyms.ts). `type` selects the corpus:
 *
 *   - `coffee` (default) — the historical coffee-only search
 *   - `news`             — journal articles (title/summary/category)
 *   - `all`              — both, each item tagged with its `type`
 *
 * This is the endpoint an answer engine calls for "specialty coffee roaster"
 * style queries without having to know which corpus to query.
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

    const result = await querySearch(url, lang, { defaultLimit: 10, maxLimit: 50 });

    return jsonResponse(
      withMeta(result.items, {
        lang,
        type: result.type,
        total: result.total,
        limit: result.limit,
        offset: result.offset,
        counts: result.counts,
        q: url.searchParams.get("q")?.trim(),
        apiVersion: PUBLIC_API_VERSION,
      }),
      { lang },
    );
  }, request);
}
