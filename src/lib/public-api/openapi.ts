import "server-only";
import { SITE_URL } from "@/lib/seo";
import { PUBLIC_API_BASE, PUBLIC_API_VERSION } from "@/lib/public-api/core";
import { SUPPORTED_LOCALES } from "@/i18n/paths";

/**
 * Hand-maintained OpenAPI 3.1 document for the public bot API. Kept as one
 * object (rather than generated) so it can ship a precise, human-editable
 * description of the agent-facing contract — including the "wholesale is
 * quote-only" rule — without adding a build step. Update this alongside any
 * route change; the test is that every documented path exists.
 */

const errorSchema = {
  type: "object",
  required: ["error", "code"],
  properties: {
    error: { type: "string", description: "Human-readable message." },
    code: { type: "string", description: "Stable machine-readable error code." },
  },
} as const;

const packSchema = {
  type: "object",
  properties: {
    weightLabel: { type: "string", examples: ["250g", "1kg"] },
    price: { type: "string", description: "Formatted VND, e.g. 120.000₫", examples: ["120.000₫"] },
    priceVnd: { type: "integer", description: "Plain VND amount.", examples: [120000] },
    weightGrams: { type: "integer", examples: [250] },
    inStock: { type: "boolean" },
    sku: { type: "string" },
  },
} as const;

const wholesaleSchema = {
  type: "object",
  description:
    "Wholesale is available but quote-only — per-kg wholesale rates are never exposed publicly.",
  properties: {
    available: { type: "boolean" },
    minimumKg: { type: "integer", examples: [5] },
    pricing: { type: "string", const: "quote_only" },
    how: { type: "string", examples: [`POST ${PUBLIC_API_BASE}/quote-requests`] },
  },
} as const;

const eventSchema = {
  type: "object",
  properties: {
    slug: { type: "string" },
    title: { type: "string" },
    summary: { type: "string" },
    state: { type: "string", enum: ["upcoming", "ongoing", "ended"] },
    starts_at: { type: "string", description: "ISO-8601 UTC." },
    ends_at: { type: "string" },
    location_name: { type: "string" },
    location_address: { type: "string" },
    cover_url: { type: "string" },
    registration_open: { type: "boolean" },
    capacity: { type: ["integer", "null"], description: "null means no seat limit." },
    remaining: { type: ["integer", "null"] },
    gallery_count: { type: "integer" },
    url: { type: "string" },
  },
} as const;

const eventRegistrationRequest = {
  type: "object",
  required: ["event", "name"],
  description:
    "At least one of email or phone is required. A phone number is stored as given and is never verified (no OTP, no SMS); only email registrations receive a confirmation message.",
  properties: {
    event: { type: "string", description: "Event slug (or numeric id)." },
    name: { type: "string", maxLength: 200 },
    email: { type: "string", format: "email" },
    phone: { type: "string", description: "Vietnamese mobile, 10 digits starting with 0 (+84 accepted)." },
    note: { type: "string", maxLength: 1000 },
    lang: { type: "string", enum: [...SUPPORTED_LOCALES] },
    turnstileToken: { type: "string", description: "Required when the deployment configures Cloudflare Turnstile." },
    answers: {
      type: "array",
      items: {
        type: "object",
        properties: {
          question_id: { type: "integer" },
          text: { type: "string", maxLength: 2000 },
          options: { type: "array", items: { type: "string" } },
        },
      },
    },
  },
} as const;

const coffeeSchema = {
  type: "object",
  properties: {
    id: { type: "integer" },
    slug: { type: "string" },
    name: { type: "string" },
    tag: { type: "string", enum: ["EVERYDAY", "SIGNATURE", "SINGLE ORIGIN", "BLEND", "DECAF"] },
    origin: { type: "string" },
    notes: { type: "string", description: "Localized tasting notes." },
    variety: { type: "array", items: { type: "string" } },
    country: { type: "array", items: { type: "string" } },
    region: { type: "array", items: { type: "string" } },
    elevation: { type: "array", items: { type: "string" } },
    process: { type: "array", items: { type: "string" } },
    brewMethods: { type: "array", items: { type: "string", enum: ["pour-over", "phin", "cold-brew"] } },
    inStock: { type: "boolean" },
    image: { type: ["string", "null"] },
    images: { type: "array", items: { type: "string" } },
    url: { type: "string" },
    pricing: {
      type: "object",
      properties: {
        currency: { type: "string", const: "VND" },
        packs: { type: "array", items: packSchema },
        wholesale: wholesaleSchema,
      },
    },
  },
} as const;

const coffeeDetailSchema = {
  allOf: [
    coffeeSchema,
    {
      type: "object",
      properties: {
        description: { type: "array", items: { type: "string" } },
        excerpt: { type: "array", items: { type: "string" } },
        relatedSlugs: { type: "array", items: { type: "string" } },
        rating: {
          type: ["object", "null"],
          properties: { value: { type: "number" }, count: { type: "integer" } },
          description: "Approved-review aggregate, or null when the product has no reviews.",
        },
        reviews: {
          type: "array",
          items: {
            type: "object",
            properties: {
              author: { type: "string" },
              rating: { type: "integer", minimum: 1, maximum: 5 },
              title: { type: "string" },
              body: { type: "string" },
              date: { type: "string" },
            },
          },
        },
        faq: {
          type: "array",
          items: {
            type: "object",
            properties: { question: { type: "string" }, answer: { type: "string" } },
          },
          description: "Product FAQ — the same Q&A the product page marks up.",
        },
      },
    },
  ],
} as const;

const menuItemSchema = {
  type: "object",
  properties: {
    id: { type: "string", examples: ["ca-phe-sua-da"] },
    name: { type: "string", examples: ["Cà phê sữa đá"] },
    notes: { type: "string", description: "Localized tasting notes." },
  },
} as const;

const menuSchema = {
  type: "object",
  properties: {
    note: {
      type: "string",
      description: "States that café drink prices are shown in-café only and are not published online.",
    },
    sections: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string", enum: ["pour-over", "espresso"] },
          title: { type: "string" },
          label: { type: "string" },
          items: { type: "array", items: menuItemSchema },
        },
      },
    },
  },
} as const;

const faqSchema = {
  type: "object",
  properties: {
    count: { type: "integer" },
    groups: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string", enum: ["general", "coffee", "visit", "roastery", "wholesale"] },
          items: {
            type: "array",
            items: {
              type: "object",
              properties: {
                question: { type: "string" },
                answer: { type: "string" },
              },
            },
          },
        },
      },
    },
  },
} as const;

const newsSchema = {
  type: "object",
  properties: {
    slug: { type: "string" },
    title: { type: "string" },
    excerpt: { type: "string" },
    category: { type: "string" },
    categoryLabel: { type: "string", description: "Localized category name." },
    date: { type: "string", description: "ISO publish date (YYYY-MM-DD)." },
    modified: { type: "string", description: "ISO last-modified date (YYYY-MM-DD)." },
    image: { type: ["string", "null"] },
    url: { type: "string" },
    availableLocales: {
      type: "array",
      items: { type: "string" },
      description:
        "Locales this article is translated into. A locale absent here serves the Vietnamese master as a noindexed fallback.",
    },
    tags: { type: "array", items: { type: "string" } },
  },
} as const;

const newsDetailSchema = {
  allOf: [
    newsSchema,
    {
      type: "object",
      properties: {
        bodyHtml: { type: "string", description: "Article HTML, same as the article page." },
        toc: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: { type: "string" },
              text: { type: "string" },
              level: { type: "integer", enum: [2, 3] },
            },
          },
        },
      },
    },
  ],
} as const;

/** One `/search` hit when `type=all`: coffee and news share the array, so each
 *  item carries a `type` discriminator. */
const searchResultSchema = {
  oneOf: [
    { allOf: [{ type: "object", properties: { type: { const: "coffee" } }, required: ["type"] }, coffeeSchema] },
    { allOf: [{ type: "object", properties: { type: { const: "news" } }, required: ["type"] }, newsSchema] },
  ],
} as const;

const metaSchema = {
  type: "object",
  properties: {
    lang: { type: "string", enum: SUPPORTED_LOCALES },
    total: { type: "integer" },
    limit: { type: "integer" },
    offset: { type: "integer" },
    apiVersion: { type: "string" },
  },
  additionalProperties: true,
} as const;

function listResponse(item: unknown) {
  return {
    description: "OK",
    content: {
      "application/json": {
        schema: {
          type: "object",
          properties: { data: { type: "array", items: item }, meta: metaSchema },
        },
      },
    },
  };
}

function objectResponse(item: unknown) {
  return {
    description: "OK",
    content: {
      "application/json": {
        schema: {
          type: "object",
          properties: { data: item, meta: metaSchema },
        },
      },
    },
  };
}

const langParam = {
  name: "lang",
  in: "query",
  required: false,
  schema: { type: "string", enum: SUPPORTED_LOCALES, default: "en" },
  description: "Response language for descriptive copy. Structural fields never change.",
} as const;

const errorResponses = {
  "400": { description: "Bad request", content: { "application/json": { schema: errorSchema } } },
  "404": { description: "Not found", content: { "application/json": { schema: errorSchema } } },
  "429": { description: "Rate limited", content: { "application/json": { schema: errorSchema } } },
  "503": { description: "Upstream unavailable", content: { "application/json": { schema: errorSchema } } },
} as const;

const jsonBody = (schema: unknown, required: boolean) => ({
  required,
  content: { "application/json": { schema } },
});

export function buildOpenApiDocument(): Record<string, unknown> {
  return {
    openapi: "3.1.0",
    info: {
      title: "Epic Coffee Roaster Public API",
      version: PUBLIC_API_VERSION,
      summary:
        "Bot-friendly, no-auth read + limited-write API for Epic Coffee Roaster (specialty coffee, wholesale, OEM).",
      description:
        "Unauthenticated JSON API intended for AI agents and answer engines. Reads expose the live WooCommerce catalog (prices, stock, origins). Writes submit sample requests, wholesale/OEM quote requests and newsletter subscriptions; they are rate-limited and honeypot-protected, not captcha-gated. Wholesale per-kg pricing is never published — request a quote instead. Localized via `lang` or `Accept-Language` (en, vi, ru, hi, zh, ko, ja).",
      contact: { url: SITE_URL },
      license: { name: "See site terms", url: `${SITE_URL}/en/terms` },
    },
    servers: [{ url: `${SITE_URL}${PUBLIC_API_BASE}` }],
    "x-mcp-endpoint": `${SITE_URL}/api/mcp`,
    "x-llms-txt": `${SITE_URL}/llms.txt`,
    tags: [
      { name: "Coffee", description: "Live catalog, search, prices and stock." },
      { name: "Store", description: "Address, hours, services, shipping and payments." },
      { name: "Journal", description: "Blog / news articles — search and read." },
      { name: "Orders", description: "Order tracking by code." },
      { name: "Forms", description: "Bot-friendly write actions (rate-limited)." },
    ],
    paths: {
      "/site-search": {
        get: {
          tags: ["Coffee", "Journal", "Store"],
          operationId: "siteSearch",
          summary: "Rank relevant coffee and site content for an AI agent.",
          parameters: [
            { name: "q", in: "query", required: true, schema: { type: "string", minLength: 1, maxLength: 300 } },
            { name: "type", in: "query", required: false, schema: { type: "array", items: { type: "string", enum: ["coffee", "news", "faq", "store", "service", "menu"] } } },
            langParam,
            { name: "limit", in: "query", schema: { type: "integer", default: 5, minimum: 1, maximum: 20 } },
            { name: "offset", in: "query", schema: { type: "integer", default: 0, minimum: 0 } },
          ],
          responses: {
            "200": {
              description: "Ranked snippets with stable IDs, absolute source URLs, locale-prefixed relative paths (`path`, for in-app navigation), matched terms and partial-source warnings.",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      data: { type: "array", items: { type: "object", additionalProperties: true } },
                      meta: metaSchema,
                    },
                  },
                },
              },
            },
            ...errorResponses,
          },
        },
      },
      "/coffee": {
        get: {
          tags: ["Coffee"],
          operationId: "listCoffee",
          summary: "List the live coffee catalog.",
          parameters: [
            langParam,
            { name: "q", in: "query", schema: { type: "string" }, description: "Keyword search (EN/VI synonyms)." },
            { name: "country", in: "query", schema: { type: "string" }, description: "Country filter, comma-separated." },
            { name: "region", in: "query", schema: { type: "string" } },
            { name: "variety", in: "query", schema: { type: "string" } },
            { name: "process", in: "query", schema: { type: "string" } },
            { name: "tag", in: "query", schema: { type: "string" } },
            { name: "brew", in: "query", schema: { type: "string", enum: ["pour-over", "phin", "cold-brew"] } },
            { name: "inStock", in: "query", schema: { type: "boolean" } },
            { name: "minPrice", in: "query", schema: { type: "integer" }, description: "VND, smallest pack." },
            { name: "maxPrice", in: "query", schema: { type: "integer" } },
            { name: "limit", in: "query", schema: { type: "integer", default: 20, maximum: 100 } },
            { name: "offset", in: "query", schema: { type: "integer", default: 0 } },
          ],
          responses: { "200": listResponse(coffeeSchema), ...errorResponses },
        },
      },
      "/coffee/{slug}": {
        get: {
          tags: ["Coffee"],
          operationId: "getCoffee",
          summary: "One coffee by slug.",
          parameters: [
            { name: "slug", in: "path", required: true, schema: { type: "string" } },
            langParam,
          ],
          responses: { "200": objectResponse(coffeeDetailSchema), ...errorResponses },
        },
      },
      "/search": {
        get: {
          tags: ["Coffee", "Journal"],
          operationId: "search",
          summary: "Unified relevance search across coffee and the journal.",
          description:
            "`type=coffee` (default) returns the relevance-ranked catalog; `type=news` searches journal articles; `type=all` returns both, each item carrying a `type` discriminator. Coffee matching expands EN/VI synonyms.",
          parameters: [
            { name: "q", in: "query", required: true, schema: { type: "string" } },
            {
              name: "type",
              in: "query",
              required: false,
              schema: { type: "string", enum: ["coffee", "news", "all"], default: "coffee" },
              description: "Which corpus to search. Defaults to `coffee` (historical shape).",
            },
            langParam,
            { name: "limit", in: "query", schema: { type: "integer", default: 10, maximum: 50 } },
            { name: "offset", in: "query", schema: { type: "integer", default: 0 } },
          ],
          responses: {
            "200": {
              description:
                "OK — `data` is coffee items when `type=coffee`, news items when `type=news`, or a mixed list tagged with `type` when `type=all`. `meta.counts` reports matches per corpus.",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      data: { type: "array", items: searchResultSchema },
                      meta: metaSchema,
                    },
                  },
                },
              },
            },
            ...errorResponses,
          },
        },
      },
      "/store": {
        get: {
          tags: ["Store"],
          operationId: "getStore",
          summary: "NAP, hours, services, shipping and payment facts.",
          parameters: [langParam],
          responses: { "200": objectResponse({ type: "object", additionalProperties: true }), ...errorResponses },
        },
      },
      "/services": {
        get: {
          tags: ["Store"],
          operationId: "listServices",
          summary: "B2B services (wholesale, OEM, café setup, machines, cupping).",
          parameters: [langParam],
          responses: { "200": listResponse({ type: "object", additionalProperties: true }), ...errorResponses },
        },
      },
      "/menu": {
        get: {
          tags: ["Store"],
          operationId: "getMenu",
          summary: "Café drink menu (pour-over board and espresso bar).",
          description:
            "Drink names with localized tasting notes. No prices — café drink prices are shown in-café only and are never published online.",
          parameters: [langParam],
          responses: { "200": objectResponse(menuSchema), ...errorResponses },
        },
      },
      "/faqs": {
        get: {
          tags: ["Store"],
          operationId: "getFaqs",
          summary: "FAQ answers (general, coffee, visit, roastery, wholesale).",
          description:
            "The same question/answer sets the site renders and marks up with FAQPage, grouped by topic.",
          parameters: [langParam],
          responses: { "200": objectResponse(faqSchema), ...errorResponses },
        },
      },
      "/news": {
        get: {
          tags: ["Journal"],
          operationId: "listNews",
          summary: "Journal index (filter by keyword and category).",
          parameters: [
            langParam,
            { name: "q", in: "query", schema: { type: "string" }, description: "Keyword over title/summary/category." },
            {
              name: "category",
              in: "query",
              schema: { type: "string" },
              description:
                "Category slug: roastery-update, bean-release, coffee-origin, event, press, retail, b2b-roasting, oem-packaging, cafe-setup, barista-training, equipment.",
            },
            { name: "limit", in: "query", schema: { type: "integer", default: 20, maximum: 100 } },
            { name: "offset", in: "query", schema: { type: "integer", default: 0 } },
          ],
          responses: { "200": listResponse(newsSchema), ...errorResponses },
        },
      },
      "/news/{slug}": {
        get: {
          tags: ["Journal"],
          operationId: "getNews",
          summary: "One journal article by slug.",
          description: "Returns the article HTML and its table of contents.",
          parameters: [
            { name: "slug", in: "path", required: true, schema: { type: "string" } },
            langParam,
          ],
          responses: { "200": objectResponse(newsDetailSchema), ...errorResponses },
        },
      },
      "/samples/options": {
        get: {
          tags: ["Forms"],
          operationId: "getSampleOptions",
          summary: "Valid taste/brew values for /sample-requests.",
          parameters: [langParam],
          responses: { "200": objectResponse({ type: "object", additionalProperties: true }), ...errorResponses },
        },
      },
      "/quotes/options": {
        get: {
          tags: ["Forms"],
          operationId: "getQuoteOptions",
          summary: "Valid topic values for /quote-requests.",
          parameters: [langParam],
          responses: { "200": objectResponse({ type: "object", additionalProperties: true }), ...errorResponses },
        },
      },
      "/orders/{code}": {
        get: {
          tags: ["Orders"],
          operationId: "trackOrder",
          summary: "Track an order by its EPIC- code.",
          description:
            "PII-free: returns status and shipping only, never customer details. Code format is `EPIC-` plus 6 characters from the alphabet `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (no I, O, 0 or 1); anything else returns 400 `invalid_order_code` before any lookup. `X-RateLimit-Remaining` reports the budget left.",
          parameters: [
            {
              name: "code",
              in: "path",
              required: true,
              schema: { type: "string", pattern: "^EPIC-[A-HJ-NP-Z2-9]{6}$" },
              examples: ["EPIC-7K3M9X"],
            },
          ],
          responses: { "200": objectResponse({ type: "object", additionalProperties: true }), ...errorResponses },
        },
      },
      "/sample-requests": {
        post: {
          tags: ["Forms"],
          operationId: "submitSampleRequest",
          summary: "Submit a free sample request (no captcha).",
          requestBody: jsonBody(
            {
              type: "object",
              required: ["name", "phone", "province", "ward", "street"],
              properties: {
                name: { type: "string" },
                phone: { type: "string", description: "VN mobile, 10 digits starting with 0." },
                province: { type: "string" },
                ward: { type: "string" },
                street: { type: "string" },
                email: { type: "string", format: "email" },
                taste: { type: "string", enum: ["robusta_natural", "robusta_honey", "arabica_vn"] },
                brew: { type: "string", enum: ["phin", "espresso", "coldbrew", "pourover"] },
                lang: { type: "string", enum: SUPPORTED_LOCALES },
              },
            },
            true,
          ),
          responses: {
            "201": { description: "Received", content: { "application/json": { schema: { type: "object", properties: { data: { type: "object", properties: { reference: { type: "string" }, status: { type: "string" } } } } } } } },
            ...errorResponses,
          },
        },
      },
      "/quote-requests": {
        post: {
          tags: ["Forms"],
          operationId: "submitQuoteRequest",
          summary: "Request a wholesale / OEM / café-setup quote.",
          requestBody: jsonBody(
            {
              type: "object",
              required: ["businessName", "contact", "phone", "topic"],
              properties: {
                businessName: { type: "string" },
                contact: { type: "string", description: "Email or Zalo." },
                phone: { type: "string" },
                topic: { type: "string", enum: ["wholesale", "oem", "setup", "other"] },
                details: { type: "string" },
                lang: { type: "string", enum: SUPPORTED_LOCALES },
              },
            },
            true,
          ),
          responses: {
            "201": { description: "Received", content: { "application/json": { schema: { type: "object", properties: { data: { type: "object" } } } } } },
            ...errorResponses,
          },
        },
      },
      "/events": {
        get: {
          tags: ["Events"],
          operationId: "listEvents",
          summary: "Published coffee events (upcoming and past).",
          description:
            "Cuppings, brew classes and roastery nights. Content is authored in Vietnamese and English only; other languages return the Vietnamese master.",
          parameters: [
            langParam,
            { name: "status", in: "query", schema: { type: "string", enum: ["upcoming", "past", "all"], default: "all" } },
          ],
          responses: { "200": listResponse(eventSchema), ...errorResponses },
        },
      },
      "/events/{slug}": {
        get: {
          tags: ["Events"],
          operationId: "getEvent",
          summary: "One event with its description, gallery and registration questions.",
          parameters: [
            { name: "slug", in: "path", required: true, schema: { type: "string" } },
            langParam,
          ],
          responses: {
            "200": {
              description: "Event detail, including the questions the registration form renders.",
            },
            ...errorResponses,
          },
        },
      },
      "/events/registrations": {
        post: {
          tags: ["Events"],
          operationId: "registerForEvent",
          summary: "Register for an event (no account required).",
          description:
            "A repeat submission from the same email/phone returns status already_registered with the original code. When the event is full and the waitlist is enabled the registration becomes waitlisted with a position.",
          requestBody: {
            required: true,
            content: { "application/json": { schema: eventRegistrationRequest } },
          },
          responses: {
            "201": { description: "{ status: confirmed|waitlisted, code, waitlist_position, contact_channel, email_status }" },
            "200": { description: "{ status: already_registered, code }" },
            ...errorResponses,
          },
        },
      },
      "/events/registrations/{code}": {
        get: {
          tags: ["Events"],
          operationId: "getEventRegistration",
          summary: "Look up a registration by code plus the email or phone used.",
          parameters: [
            { name: "code", in: "path", required: true, schema: { type: "string" } },
            { name: "email", in: "query", schema: { type: "string", format: "email" } },
            { name: "phone", in: "query", schema: { type: "string" } },
            langParam,
          ],
          responses: { "200": { description: "Registration status and waitlist position." }, ...errorResponses },
        },
      },
      "/newsletter-subscriptions": {
        post: {
          tags: ["Forms"],
          operationId: "subscribeNewsletter",
          summary: "Subscribe an email to the newsletter.",
          requestBody: jsonBody(
            {
              type: "object",
              required: ["email"],
              properties: {
                email: { type: "string", format: "email" },
                lang: { type: "string", enum: SUPPORTED_LOCALES },
              },
            },
            true,
          ),
          responses: {
            "201": { description: "Subscribed", content: { "application/json": { schema: { type: "object", properties: { data: { type: "object" } } } } } },
            "202": { description: "Pending confirmation (double opt-in)" },
            ...errorResponses,
          },
        },
      },
    },
    components: {
      schemas: {
        Coffee: coffeeSchema,
        CoffeeDetail: coffeeDetailSchema,
        Pack: packSchema,
        Menu: menuSchema,
        Faqs: faqSchema,
        News: newsSchema,
        NewsDetail: newsDetailSchema,
        Error: errorSchema,
        Meta: metaSchema,
      },
    },
  };
}
