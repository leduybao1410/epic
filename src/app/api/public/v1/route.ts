import { SITE_URL } from "@/lib/seo";
import { SUPPORTED_LOCALES } from "@/i18n/paths";
import {
  PUBLIC_API_BASE,
  PUBLIC_API_NAME,
  PUBLIC_API_VERSION,
  jsonResponse,
  preflightResponse,
  resolveLang,
  run,
  withMeta,
} from "@/lib/public-api/core";

/**
 * API index — the first thing a bot or a curious agent should hit. Points at
 * the OpenAPI spec, the MCP endpoint and the human/LLM docs, and lists every
 * route so discovery doesn't depend on reading the spec first.
 */
export function OPTIONS() {
  return preflightResponse();
}

export function GET(request: Request) {
  return run(async () => {
    const lang = resolveLang(request);
    return jsonResponse(
      withMeta(
        {
          name: PUBLIC_API_NAME,
          version: PUBLIC_API_VERSION,
          base: PUBLIC_API_BASE,
          openapi: `${SITE_URL}${PUBLIC_API_BASE}/openapi.json`,
          mcp: `${SITE_URL}/api/mcp`,
          docs: `${SITE_URL}/llms.txt`,
          auth: "none",
          languages: SUPPORTED_LOCALES,
          read: [
            `${PUBLIC_API_BASE}/coffee`,
            `${PUBLIC_API_BASE}/coffee/{slug}`,
            `${PUBLIC_API_BASE}/search?q=`,
            `${PUBLIC_API_BASE}/store`,
            `${PUBLIC_API_BASE}/services`,
            `${PUBLIC_API_BASE}/menu`,
            `${PUBLIC_API_BASE}/faqs`,
            `${PUBLIC_API_BASE}/news`,
            `${PUBLIC_API_BASE}/news/{slug}`,
            `${PUBLIC_API_BASE}/events`,
            `${PUBLIC_API_BASE}/events/{slug}`,
            `${PUBLIC_API_BASE}/samples/options`,
            `${PUBLIC_API_BASE}/quotes/options`,
            `${PUBLIC_API_BASE}/orders/{code}`,
          ],
          write: [
            `${PUBLIC_API_BASE}/sample-requests`,
            `${PUBLIC_API_BASE}/quote-requests`,
            `${PUBLIC_API_BASE}/newsletter-subscriptions`,
            `${PUBLIC_API_BASE}/events/registrations`,
          ],
          samples: {
            options: `${PUBLIC_API_BASE}/samples/options`,
            submit: `${PUBLIC_API_BASE}/sample-requests`,
            note: "Free sample kit, shipped nationwide in Việt Nam, one per household. /samples/options documents the required fields and the taste and brew choices.",
          },
          wholesale: {
            pricing: "quote_only",
            submit: `${PUBLIC_API_BASE}/quote-requests`,
            note: "Wholesale per-kg pricing is never published; request a quote.",
          },
          orders: {
            track: `${PUBLIC_API_BASE}/orders/{code}`,
            humanPage: `${SITE_URL}/en/track?code=EPIC-ZPXE57`,
            codeFormat: "EPIC- plus six letters/digits (e.g. EPIC-ZPXE57)",
            note: "No login. Returns status and shipping only, never personal data.",
          },
        },
        { lang },
      ),
      { lang },
    );
  }, request);
}
