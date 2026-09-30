import {
  PUBLIC_API_VERSION,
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
 * Live coffee catalog. Fully unauthenticated and bot-oriented: supports
 * structured filters + free-text keyword search (EN/VI synonyms), pagination
 * and language selection. Never exposes wholesale tier pricing.
 */
export async function GET(request: Request) {
  return run(async () => {
    const url = new URL(request.url);
    const lang = resolveLang(request);
    const result = await queryCoffee(url, lang);

    return jsonResponse(
      withMeta(result.items, {
        lang,
        total: result.total,
        limit: result.limit,
        offset: result.offset,
        apiVersion: PUBLIC_API_VERSION,
        wholesalePricing: "quote_only",
        filters: result.filters,
      }),
      { lang },
    );
  }, request);
}
