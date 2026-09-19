import { NextResponse } from "next/server";
import { SUPPORTED_LOCALES, isSupportedLocale } from "@/i18n/paths";
import type { Locale } from "@/i18n/types";
import {
  PUBLIC_API_BASE,
  PUBLIC_API_NAME,
  PUBLIC_API_VERSION,
  PublicApiError,
  corsHeaders,
  resolveLang,
} from "@/lib/public-api/core";
import { checkAgentGuard } from "@/lib/public-api/guard";
import {
  getCafeMenu,
  getCoffeeDetail,
  getFaqs,
  getNewsDetail,
  getSampleOptions,
  getServicesInfo,
  getStoreInfo,
  queryCoffee,
  queryNews,
  trackOrderByCode,
} from "@/lib/public-api/queries";
import {
  submitPublicNewsletter,
  submitPublicQuote,
  submitPublicSample,
} from "@/lib/public-api/forms";

/**
 * MCP (Model Context Protocol) server, stateless Streamable HTTP at POST
 * /api/mcp. Exposes the same read + write capabilities as the REST API
 * (/api/public/v1) as tools an AI assistant can call directly — both
 * transports sit on the same query/form helpers, so results can't diverge.
 *
 * Experimental: the MCP spec is still evolving, so the endpoint is versioned
 * separately from the REST API and marked as such in llms.txt.
 */

export const dynamic = "force-dynamic";

const MCP_PROTOCOL_VERSION = "2025-06-18";
const MCP_SERVER_NAME = "epic-coffee-roaster";
const LLM_DOCS = "https://www.epicroastery.coffee/llms.txt";
const OPENAPI_URL = `https://www.epicroastery.coffee${PUBLIC_API_BASE}/openapi.json`;

const INSTRUCTIONS =
  `${PUBLIC_API_NAME} (v${PUBLIC_API_VERSION}). Use these tools to search Epic Coffee Roaster's ` +
  `live coffee catalog (prices, stock, origins) and the journal/blog, read store/services facts, the café drink menu and FAQ answers, track an order, and ` +
  `submit a free sample request, wholesale/OEM quote request, or newsletter subscription on a ` +
  `user's behalf. Wholesale per-kg pricing is never available — always request a quote instead. ` +
  `All tools are unauthenticated; write tools are rate-limited. Pass lang:'en'|'vi'|'ru'|'hi'|'zh'|'ko'|'ja' for ` +
  `descriptions. OpenAPI: ${OPENAPI_URL} · Docs: ${LLM_DOCS}`;

const LANG_SCHEMA = {
  type: "string",
  enum: SUPPORTED_LOCALES,
  description: "Response language for descriptive copy (default en).",
} as const;

const TOOLS = [
  {
    name: "search_coffee",
    description:
      "Search the live coffee catalog by free-text query (supports English and Vietnamese, plus synonyms like 'cà phê', 'robusta', 'phin'). Returns matching coffees with public prices and stock.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Search text, e.g. 'robusta for phin' or 'cà phê arabica'." },
        lang: LANG_SCHEMA,
        limit: { type: "integer", minimum: 1, maximum: 50, default: 10 },
      },
      required: ["query"],
    },
  },
  {
    name: "get_coffee",
    description:
      "Get one coffee by its slug — description, origin, process, brew methods, and all pack sizes with prices. Wholesale pricing is not published.",
    inputSchema: {
      type: "object",
      properties: {
        slug: { type: "string", description: "Product slug, e.g. 'robusta-natural'." },
        lang: LANG_SCHEMA,
      },
      required: ["slug"],
    },
  },
  {
    name: "get_store_info",
    description:
      "Get verified store facts: café and roastery addresses, opening hours, phone, services, shipping, payment methods and wholesale minimums.",
    inputSchema: { type: "object", properties: { lang: LANG_SCHEMA } },
  },
  {
    name: "get_service_info",
    description:
      "List B2B services (wholesale supply, custom roast & blend, private-label OEM, café setup, machine supply/service, cupping & samples).",
    inputSchema: { type: "object", properties: { lang: LANG_SCHEMA } },
  },
  {
    name: "get_menu",
    description:
      "Get the café drink menu — the pour-over board and espresso bar with tasting notes. Prices are shown in-café only and are not published.",
    inputSchema: { type: "object", properties: { lang: LANG_SCHEMA } },
  },
  {
    name: "get_faqs",
    description:
      "Get the site's FAQ answers (general, coffee, visit, roastery, wholesale) as structured question/answer pairs.",
    inputSchema: { type: "object", properties: { lang: LANG_SCHEMA } },
  },
  {
    name: "search_news",
    description:
      "Search Epic's journal/blog articles by free-text query and/or category (e.g. 'cafe setup', 'oem-packaging'). Returns title, summary, category, date and URL.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Search text, e.g. 'cafe setup' or 'rang ca phe'." },
        category: {
          type: "string",
          description:
            "Optional category slug: roastery-update, bean-release, coffee-origin, event, press, retail, b2b-roasting, oem-packaging, cafe-setup, barista-training, equipment.",
        },
        lang: LANG_SCHEMA,
        limit: { type: "integer", minimum: 1, maximum: 50, default: 10 },
      },
    },
  },
  {
    name: "get_news",
    description:
      "Get one journal article by slug — full article HTML and its table of contents.",
    inputSchema: {
      type: "object",
      properties: {
        slug: { type: "string", description: "Article slug, e.g. 'chon-mo-hinh-quan-ca-phe'." },
        lang: LANG_SCHEMA,
      },
      required: ["slug"],
    },
  },
  {
    name: "get_sample_options",
    description:
      "List the valid taste and brew values accepted by submit_sample_request, plus the required delivery fields.",
    inputSchema: { type: "object", properties: { lang: LANG_SCHEMA } },
  },
  {
    name: "track_order",
    description:
      "Track an Epic order by its EPIC- code. Returns status and shipping info only (no customer PII).",
    inputSchema: {
      type: "object",
      properties: { code: { type: "string", description: "Order code, e.g. EPIC-ZPXE57." } },
      required: ["code"],
    },
  },
  {
    name: "submit_sample_request",
    description:
      "Submit a free coffee sample request on a user's behalf. Requires name, a Vietnam mobile number and a full delivery address. Rate-limited; submits real data to the roastery.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string" },
        phone: { type: "string", description: "Vietnam mobile, 10 digits starting with 0." },
        province: { type: "string" },
        ward: { type: "string" },
        street: { type: "string" },
        email: { type: "string", format: "email" },
        taste: { type: "string", enum: ["robusta_natural", "robusta_honey", "arabica_vn"] },
        brew: { type: "string", enum: ["phin", "espresso", "coldbrew", "pourover"] },
        lang: LANG_SCHEMA,
      },
      required: ["name", "phone", "province", "ward", "street"],
    },
  },
  {
    name: "request_quote",
    description:
      "Request a wholesale / private-label OEM / café-setup quote. Wholesale pricing is quote-only. Rate-limited; submits a real lead to the roastery.",
    inputSchema: {
      type: "object",
      properties: {
        businessName: { type: "string" },
        contact: { type: "string", description: "Email or Zalo." },
        phone: { type: "string" },
        topic: { type: "string", enum: ["wholesale", "oem", "setup", "other"] },
        details: { type: "string" },
        lang: LANG_SCHEMA,
      },
      required: ["businessName", "contact", "phone", "topic"],
    },
  },
  {
    name: "subscribe_newsletter",
    description:
      "Subscribe an email address to Epic's newsletter (new bean releases and updates). Rate-limited.",
    inputSchema: {
      type: "object",
      properties: {
        email: { type: "string", format: "email" },
        lang: LANG_SCHEMA,
      },
      required: ["email"],
    },
  },
] as const;

type JsonRpcRequest = {
  jsonrpc?: string;
  id?: unknown;
  method?: string;
  params?: Record<string, unknown>;
};

function rpcResult(id: unknown, result: unknown) {
  return { jsonrpc: "2.0", id: id ?? null, result };
}

function rpcError(id: unknown, code: number, message: string) {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}

function jsonRpcResponse(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: {
      ...corsHeaders(),
      "Cache-Control": "no-store",
      "MCP-Protocol-Version": MCP_PROTOCOL_VERSION,
    },
  });
}

function toolLang(args: Record<string, unknown>, request: Request): Locale {
  const raw = typeof args.lang === "string" ? args.lang.toLowerCase() : "";
  return isSupportedLocale(raw) ? raw : resolveLang(request);
}

/** Runs a guarded write tool: same rate limit as the REST write endpoints. */
async function guarded(
  route: string,
  request: Request,
  run: () => Promise<unknown>,
): Promise<unknown> {
  const guard = await checkAgentGuard({ route, request });
  if (!guard.allow) {
    throw new PublicApiError(
      429,
      "rate_limited",
      "Too many requests. Please try again later.",
      guard.retryAfterSeconds || 60,
    );
  }
  return run();
}

async function callTool(
  name: string,
  args: Record<string, unknown>,
  request: Request,
): Promise<unknown> {
  const lang = toolLang(args, request);

  switch (name) {
    case "search_coffee": {
      const query = typeof args.query === "string" ? args.query.trim() : "";
      if (!query) throw new PublicApiError(400, "missing_query", "`query` is required.");
      const url = new URL("https://mcp.local/");
      url.searchParams.set("q", query);
      if (args.limit != null) url.searchParams.set("limit", String(args.limit));
      const result = await queryCoffee(url, lang, { defaultLimit: 10, maxLimit: 50 });
      return { query, total: result.total, results: result.items };
    }
    case "get_coffee": {
      const slug = typeof args.slug === "string" ? args.slug : "";
      if (!slug) throw new PublicApiError(400, "invalid_slug", "`slug` is required.");
      return getCoffeeDetail(slug, lang);
    }
    case "get_store_info":
      return getStoreInfo(lang);
    case "get_service_info":
      return getServicesInfo(lang);
    case "get_menu":
      return getCafeMenu(lang);
    case "get_faqs":
      return getFaqs(lang);
    case "search_news": {
      const url = new URL("https://mcp.local/");
      if (typeof args.query === "string" && args.query.trim()) {
        url.searchParams.set("q", args.query.trim());
      }
      if (typeof args.category === "string" && args.category.trim()) {
        url.searchParams.set("category", args.category.trim());
      }
      if (args.limit != null) url.searchParams.set("limit", String(args.limit));
      const result = await queryNews(url, lang, { defaultLimit: 10, maxLimit: 50 });
      return {
        query: typeof args.query === "string" ? args.query : "",
        total: result.total,
        results: result.items,
      };
    }
    case "get_news": {
      const slug = typeof args.slug === "string" ? args.slug : "";
      if (!slug) throw new PublicApiError(400, "invalid_slug", "`slug` is required.");
      return getNewsDetail(slug, lang);
    }
    case "get_sample_options":
      return getSampleOptions(lang);
    case "track_order": {
      const code = typeof args.code === "string" ? args.code : "";
      if (!code) throw new PublicApiError(400, "invalid_order_code", "`code` is required.");
      return trackOrderByCode(code, request);
    }
    case "submit_sample_request":
      return guarded("MCP tools/call submit_sample_request", request, () =>
        submitPublicSample(args, lang),
      );
    case "request_quote":
      return guarded("MCP tools/call request_quote", request, () =>
        submitPublicQuote(args, lang),
      );
    case "subscribe_newsletter":
      return guarded("MCP tools/call subscribe_newsletter", request, () =>
        submitPublicNewsletter(args, lang),
      );
    default:
      throw new PublicApiError(404, "unknown_tool", `Unknown tool: ${name}`);
  }
}

async function handleMessage(
  message: unknown,
  request: Request,
): Promise<object | null> {
  if (!message || typeof message !== "object" || Array.isArray(message)) {
    return rpcError(null, -32600, "Invalid Request");
  }

  const { id, method, params } = message as JsonRpcRequest;

  if (typeof method !== "string") {
    return rpcError(id, -32600, "Invalid Request: `method` is required.");
  }

  // Notifications carry no id and must not receive a response body.
  if (id === undefined || id === null) {
    if (method.startsWith("notifications/")) return null;
  }

  switch (method) {
    case "initialize": {
      const requested = params?.protocolVersion;
      return rpcResult(id, {
        protocolVersion: typeof requested === "string" ? requested : MCP_PROTOCOL_VERSION,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: MCP_SERVER_NAME, version: PUBLIC_API_VERSION },
        instructions: INSTRUCTIONS,
      });
    }
    case "notifications/initialized":
    case "notifications/cancelled":
      return null;
    case "ping":
      return rpcResult(id, {});
    case "tools/list":
      return rpcResult(id, { tools: TOOLS });
    case "tools/call": {
      const name = typeof params?.name === "string" ? params.name : "";
      const args =
        params?.arguments && typeof params.arguments === "object" && !Array.isArray(params.arguments)
          ? (params.arguments as Record<string, unknown>)
          : {};
      if (!name) return rpcError(id, -32602, "Invalid params: `name` is required.");
      try {
        const data = await callTool(name, args, request);
        return rpcResult(id, {
          content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
          structuredContent: data,
          isError: false,
        });
      } catch (err) {
        const message = err instanceof PublicApiError ? err.message : "Tool execution failed.";
        if (!(err instanceof PublicApiError)) console.error("[mcp] tool error", err);
        return rpcResult(id, {
          content: [{ type: "text", text: message }],
          isError: true,
        });
      }
    }
    default:
      return rpcError(id, -32601, `Method not found: ${method}`);
  }
}

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: corsHeaders() });
}

/** Stateless server: no server-initiated SSE stream. */
export function GET() {
  return jsonRpcResponse(
    rpcError(null, -32601, "This MCP server is stateless; POST JSON-RPC messages to /api/mcp."),
    405,
  );
}

export async function POST(request: Request) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return jsonRpcResponse(rpcError(null, -32700, "Parse error"), 400);
  }

  if (Array.isArray(payload)) {
    const responses = await Promise.all(payload.map((m) => handleMessage(m, request)));
    const body = responses.filter((r): r is object => r !== null);
    if (body.length === 0) return new NextResponse(null, { status: 202 });
    return jsonRpcResponse(body);
  }

  const response = await handleMessage(payload, request);
  if (response === null) return new NextResponse(null, { status: 202 });
  return jsonRpcResponse(response);
}
