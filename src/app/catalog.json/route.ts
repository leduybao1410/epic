import { buildCatalogIndex } from "@/lib/catalog";
import { corsHeaders, preflightResponse } from "@/lib/public-api/core";

/**
 * Machine-readable twin of /sitemap.xml — every indexable URL grouped by type
 * (products, articles, static pages) with per-locale alternates, plus live
 * price/stock for the coffee catalog and the public API/MCP endpoints.
 *
 * Sits beside robots.txt and sitemap.xml at the site root, outside the
 * internal `/api/` namespace, so it is crawlable by default and needs no
 * API key. Prices are a short-lived snapshot; the authoritative live values
 * are the public API endpoints linked in the body.
 */
export const dynamic = "force-dynamic";

export function OPTIONS() {
  return preflightResponse();
}

export async function GET() {
  const catalog = await buildCatalogIndex();
  return Response.json(catalog, {
    headers: {
      ...corsHeaders(),
      // Discovery doc, not a price feed — a short CDN window is enough, and
      // stale-while-revalidate keeps it cheap under crawler bursts.
      "Cache-Control": "public, max-age=0, s-maxage=300, stale-while-revalidate=3600",
    },
  });
}
