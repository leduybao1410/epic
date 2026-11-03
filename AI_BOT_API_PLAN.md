# Epic Coffee — AI Bot Open API Plan

Status: **draft plan** (no production code changed yet)
Owner: EPIC website
Last updated: 2026-09-18

Goal: make `epicroastery.coffee` first-class for AI agents and answer engines — not just
crawlable, but **callable**. A bot answering "specialty coffee roaster in Saigon" should be able
to search the live catalog, read real prices and stock, look up store facts, and actually
*submit* a sample request or quote request — with no human captcha and no API key.

---

## 1. Decisions (locked)

| Topic | Decision |
|---|---|
| Deliverable | Written plan/design doc (this file); no code yet |
| Access mechanisms | Public REST + OpenAPI 3.1, MCP server, JSON-LD/schema.org, extended `llms.txt` |
| Read vs write | Read + **limited** writes (sample, quote, newsletter, order tracking) |
| Bot actions | Search coffee + live prices; submit sample; request wholesale/OEM quote; track order; newsletter subscribe |
| Auth | **No auth for reads or writes.** Writes are rate-limited + honeypot, no Turnstile |
| Wholesale pricing | **Never public.** API returns "request a quote" instead of per-kg tiers |
| Language | Bilingual EN + VI, controlled by `lang` / `Accept-Language` |
| Rate-limit + storage | Reuse WordPress/WooCommerce REST: new companion WP module via shared secret |
| MCP hosting | Same Next.js app, streamable HTTP at `/api/mcp` |
| MCP scope | Read **and** write tools (mirrors REST) |
| Search | Structured filters + EN/VI keyword synonyms |
| Order tracking | Order code only (same secret-by-unguessability as `/track`) |
| Google Business Profile | Out of scope — website API only |
| Jira | Task checklist in this doc only; no Jira writes |

---

## 2. What already exists (reuse, don't rebuild)

- **Live catalog**: `src/lib/products.ts` — `getProducts`, `getProductBySlug`,
  `getProductVariations` read WooCommerce live (`cache: "no-store"`). `Bean` already carries
  price, stock, variety/country/region/elevation/process, brew methods, images, descriptions,
  and pack `variations`.
- **Blog/news**: `src/lib/news.ts`.
- **Store/NAP + hours + services**: `src/lib/seo.ts` (`SITE_ADDRESS`, `SITE_PHONE`, `SITE_SAME_AS`,
  `SITE_KNOWS_ABOUT`), `src/lib/data.ts` (`services`, `hours`, `pourover`, `espresso`).
- **Write plumbing (server-side, shared-secret to WordPress)**:
  - Sample → `src/lib/sample.ts` → WP `epic-sample/v1/request` (module `epic-sample-requests`);
    persists to a WP table + emails staff, `X-Epic-Secret` gated.
  - Wholesale quote → `src/lib/wholesale.ts` → WP `epic-wholesale/v1/inquiry`.
  - Newsletter → `src/lib/subscription.ts` → WP newsletter plugin.
  - Order lookup → `src/lib/orderLookup.ts` → WP `epic-order-codes/v1/lookup`.
- **Validation + option enums**: `SAMPLE_TASTE_OPTIONS`, `SAMPLE_BREW_OPTIONS`,
  `WHOLESALE_TOPIC_OPTIONS`, `PACK_ATTRIBUTE_NAME` in `src/lib/data.ts`; regexes/limits in each
  route handler.
- **Discovery already present**: `public/llms.txt`, JSON-LD in `src/app/layout.tsx`,
  `[lang]/coffee/[slug]/page.tsx`, `[lang]/visit/page.tsx`, `FaqSection.tsx`; `robots.ts` already
  allows AI search/training bots; `sitemap.ts`.
- **Turnstile gate** (`src/lib/turnstile.ts`) — stays on the existing UI endpoints only.

**Key rule:** public outputs must never include `Bean.wholesaleTiers` (that is the shop owner's
per-kg B2B rate). The existing public read route `/api/products/variations` is safe (base prices
only); the new catalog endpoints must explicitly strip tier data.

---

## 3. Architecture

```
AI agent / answer engine / Google Map-style discovery
        │
        │  (a) crawl+JSON-LD+llms.txt   (b) REST /api/public/v1/*   (c) MCP /api/mcp
        ▼                                        ▼                        ▼
  public HTML (already AI-crawlable)     Next.js route handlers  ── shared internal handlers ──┐
                                                │                                              │
                                                │ X-Epic-Secret                                │ (same code)
                                                ▼                                              │
                              WordPress companion module `epic-agent-api`                      │
                              ├─ POST /guard        (rate limit + honeypot verdict)           │
                              ├─ sample  → epic-sample/v1/request      (+source=agent)         │
                              ├─ quote   → epic-wholesale/v1/inquiry   (+source=agent)         │
                              └─ news    → newsletter plugin           (+source=agent)         │
                                                │
                                                ▼
                              WooCommerce catalog (read) + WP tables/emails (write)
```

- All public route handlers live under `src/app/api/public/v1/` and share a small core
  (`src/lib/public-api/`): response envelope, error helper, CORS/OPTIONS, input validation,
  `stripWholesalePricing()`, and the guard client.
- REST and MCP call the **same** internal functions, so behaviour can't drift.

---

## 4. Public REST API v1

Base: `https://www.epicroastery.coffee/api/public/v1`

### 4.1 Conventions

- **Auth**: none.
- **CORS**: `Access-Control-Allow-Origin: *`; implement `OPTIONS` for every route. No credentials.
- **Content-Type**: `application/json`; reject others with 415.
- **Language**: `?lang=en|vi`, else `Accept-Language` first tag, else `en`. Structural fields
  (ids, slugs, prices, attributes, stock) are language-neutral; descriptive copy (`notes`,
  `description`, `origin` display, service copy) follows `lang`.
- **Envelope**:

  ```json
  { "data": { }, "meta": { "lang": "en", "generatedAt": "2026-09-18T00:00:00Z" } }
  ```

  Lists add `"meta": { "total": 10, "limit": 20, "offset": 0, ... }`.
- **Errors**: `{ "error": "Human-readable message", "code": "snake_case_code" }` with proper
  status (400 validation, 404 not found, 429 rate limited, 502 upstream). Include
  `Retry-After` on 429.
- **Pagination**: `limit` (default 20, max 100), `offset` (default 0).
- **Caching**: catalog reads may use short ISR (`revalidate: 60`) except anything price-critical,
  which stays `no-store`. Public reads are read-mostly; price freshness matters for the
  answer-engine use case, so default `no-store` and let upstream CDN/Vercel handle scale.
- **Robots**: `/api/public/` must be *allowed* (see §6.4).

### 4.2 Read endpoints

| Method | Path | Purpose | Key params |
|---|---|---|---|
| GET | `/coffee` | Catalog list | `q`, `country`, `region`, `variety`, `process`, `tag`, `brew`, `inStock`, `minPrice`, `maxPrice`, `limit`, `offset`, `lang` |
| GET | `/coffee/{slug}` | One coffee, full detail | `lang` |
| GET | `/search` | Ranked convenience alias of `/coffee?q=` with synonym expansion | `q`, `limit`, `lang` |
| GET | `/store` | NAP, café + roastery, hours, phone, socials, payments, shipping summary | `lang` |
| GET | `/services` | Wholesale, OEM/private label, café setup, training, machine service, cupping | `lang` |
| GET | `/menu` | Café drink menu (pour-over board + espresso bar, tasting notes; no prices) | `lang` |
| GET | `/faqs` | FAQ answers (general/coffee/visit/roastery/wholesale) as structured Q&A | `lang` |
| GET | `/news` | Journal index | `q`, `category`, `limit`, `offset`, `lang` |
| GET | `/news/{slug}` | One article (HTML body + table of contents) | `lang` |
| GET | `/samples/options` | Valid taste + brew values with EN/VI labels | `lang` |
| GET | `/quotes/options` | Valid wholesale topic values with EN/VI labels | `lang` |
| GET | `/orders/{code}` | Track by `EPIC-` code | — |
| GET | `/openapi.json` | OpenAPI 3.1 spec | — |

**`/coffee` item shape** (summary) — no `wholesaleTiers`:

```json
{
  "id": 123, "slug": "robusta-natural", "name": "Robusta Natural",
  "tag": "EVERYDAY", "origin": "BẢO LỘC · NATURAL",
  "variety": ["Robusta"], "country": ["Vietnam"], "region": ["Bảo Lộc"],
  "process": ["Natural"], "elevation": ["600–1000m"],
  "brewMethods": ["phin"],
  "notes": "chocolate, nutty, bold with low acidity",
  "pricing": {
    "currency": "VND",
    "retailPerKg": null,
    "packs": [
      { "weightLabel": "250g", "price": "120.000₫", "priceVnd": 120000, "inStock": true, "sku": "" }
    ]
  },
  "inStock": true,
  "image": "https://...", "images": ["https://..."],
  "url": "https://www.epicroastery.coffee/en/coffee/robusta-natural"
}
```

`/coffee/{slug}` adds `description[]`, `excerpt[]`, `attributeDetails` (variety/country/region/
elevation/process), and `relatedSlugs[]`. It also adds a fixed wholesale block:

```json
"wholesale": { "available": true, "minimumKg": 5, "pricing": "quote_only",
               "how": "POST /api/public/v1/quote-requests" }
```

**`/store`** returns the verified NAP facts from `src/lib/seo.ts` + `src/lib/data.ts`:
`name`, `url`, `phone`, `email?`, `sameAs[]`, `cafeAddress`, `roasteryAddress`, `hours`
(weekday/weekend + holiday note), `geo?`, `payments[]`, `shippingSummary`, `founded`, `farm`,
`languages` (`["en","vi"]`), `services[]`, `wholesaleMinimumKg: 5`, `sampleProgram`, `knowsAbout[]`.

**`/orders/{code}`** proxies `src/lib/orderLookup.ts`, uppercases and enforces the `EPIC-` prefix
before any upstream call, returns only:
`found`, `orderNumber`, `status`, `dateCreated`, `isPaid`, `paymentMethodTitle`, `codAmount`,
`trackingCode`, `trackingUrl`, `expectedDelivery`. **No customer name/address/phone/email.**
Rate-limited harder (§8).

### 4.3 Write endpoints (no Turnstile)

Every write accepts an optional `lang` and a **honeypot field `_hp`** (must be absent/empty).
Bots fill it; humans don't. Response includes a reference id so callers can quote it.

| Method | Path | Body (required in **bold**) | Success |
|---|---|---|---|
| POST | `/sample-requests` | **name**, **phone**, **province**, **ward**, **street**; optional `email`, `taste`, `brew`, `lang`, `_hp` | `201 { data: { reference, status: "received" } }` |
| POST | `/quote-requests` | **businessName**, **contact**, **phone**, **topic**; optional `details`, `lang`, `_hp` | `201 { data: { reference, status: "received" } }` |
| POST | `/newsletter-subscriptions` | **email**; optional `lang`, `_hp` | `202 { data: { status: "pending_confirmation" } }` if double opt-in enabled, else `201` |

- Validation reuses the existing rules (VN phone `^0\d{9}$`, email, enum membership, field length
  caps). Same messages as the UI endpoints.
- The route forwards to the **existing** WordPress endpoints so staff notifications and WP
  persistence are unchanged — but with an added `source: "agent"` plus the calling
  `User-Agent`, so staff can tell bot-sourced leads apart. (Small additive change to the 3 WP
  routes; unknown fields are already ignored, so this is backward compatible.)
- **XSS/header safety**: strings are `sanitize_text_field` on the WP side already; route also
  trims and length-caps before forwarding.

### 4.4 Search semantics

`/coffee?q=` and `/search?q=` build a filter + keyword match:

- Structured filters map to `Bean` fields: `country`, `region`, `variety` (arabica/robusta),
  `process` (washed/honey/natural), `tag` (everyday/signature/single origin/blend/decaf),
  `brew` (pour-over/phin/cold-brew), price range, `inStock`.
- Keyword match over `name`, `origin`, `notes`, plus a small **EN/VI synonym table** in
  `src/lib/public-api/synonyms.ts` (e.g. `cà phê`/`coffee`, `rang`/`roast`, `sữa`/`milk`,
  `đá`/`iced`, `phin`/`vietnamese filter`, `nhân xanh`/`green bean`, `nguyên chất`/`single origin`,
  `hạt`/`whole bean`). Keep those brew-method tags out of the flavor-note list (existing
  `BREW_METHOD_TAG_SLUGS` logic already does this).
- Simple deterministic scoring (exact slug/name > tag/country > notes > synonym); no external
  model. `limit` default 10.

---

## 5. MCP server (`/api/mcp`)

- Transport: **Streamable HTTP** (JSON-RPC) at `POST /api/mcp`; stateless; optional SSE `GET`.
- No auth; same guard/rate-limit as REST writes.
- `initialize` returns server info (`epic-coffee-roaster`, version, instructions pointing at
  `/api/public/v1/openapi.json` and `llms.txt`).
- Tools (each with a JSON schema; write tools return a reference id):

  | Tool | Kind | Maps to |
  |---|---|---|
  | `search_coffee` | read | `GET /coffee` / `/search` |
  | `get_coffee` | read | `GET /coffee/{slug}` |
  | `get_store_info` | read | `GET /store` |
  | `get_service_info` | read | `GET /services` |
  | `get_menu` | read | `GET /menu` |
  | `get_faqs` | read | `GET /faqs` |
  | `search_news` | read | `GET /news` |
  | `get_news` | read | `GET /news/{slug}` |
  | `get_sample_options` | read | `GET /samples/options` |
  | `track_order` | read | `GET /orders/{code}` |
  | `submit_sample_request` | write | `POST /sample-requests` |
  | `request_quote` | write | `POST /quote-requests` |
  | `subscribe_newsletter` | write | `POST /newsletter-subscriptions` |

- Implementation: a thin JSON-RPC router in `src/app/api/mcp/route.ts` dispatching to the same
  handlers used by the REST routes (single source of truth). Mark it **experimental** in
  `llms.txt` while the MCP spec settles.
- Optional later: an MCP registry/discovery hint (`/.well-known/`) — not standard yet.

---

## 6. Discovery layer

### 6.1 OpenAPI 3.1

- Serve one machine-readable spec at `GET /api/public/v1/openapi.json` (and
  `/api/public/v1/openapi.yaml` if convenient).
- Include: servers, tags, all §4 endpoints, request/response schemas, error schema, and an
  `x-mcp-endpoint: /api/mcp` extension. Generate the spec from the same route definitions or
  hand-maintain it as a single `src/lib/public-api/openapi.ts` object so it can't drift.
- Optional: a human-readable `/developers` page rendering the spec (Phase 4).

### 6.2 `llms.txt`

Extend `public/llms.txt` with an **"API for AI agents"** section:

```
## API for AI agents

No API key required. Read the live coffee catalog, prices and stock, look up store
facts, submit a sample request or wholesale quote, track an order, and subscribe.

- Base URL: https://www.epicroastery.coffee/api/public/v1
- OpenAPI 3.1: https://www.epicroastery.coffee/api/public/v1/openapi.json
- MCP (experimental): https://www.epicroastery.coffee/api/mcp
- Languages: ?lang=en or ?lang=vi
- Writes are rate-limited; wholesale (>10kg) pricing is quote-only, never published.
```

### 6.3 JSON-LD additions

- `/coffee`: add `ItemList` of `Product` items (name, url, image, `offers.price`).
- Product page (already `Product`+`Offer`): ensure `additionalProperty` covers country/region/
  process/elevation, `category`, `image[]`, and `offers.availability`.
- `/wholesale`: add `Service` entries (or an `OfferCatalog`) for wholesale supply, OEM/private
  label, café setup, training, machine service and cupping — `serviceType`, `provider`,
  `areaServed: "VN"` — so answer engines can answer "does this roaster do private label?".
- `/visit`: enrich the existing `LocalBusiness` with `openingHoursSpecification`, `geo`, `hasMap`,
  `priceRange`, `servesCuisine`.
- Keep every JSON-LD block backed by visible page content (Google's rule) and reuse
  `toJsonLdScript()` from `src/lib/seo.ts`.

### 6.4 `robots.ts`

Currently `disallow: ["/api/", "/*/checkout"]` — which blocks the new public API. Change to
allow it while keeping internal routes blocked, e.g.:

```ts
const DISALLOW = ["/api/public/", "/*/checkout"];
const ALLOW = ["/", "/api/public/"];   // explicitly re-allow the public namespace
```

(Modern crawlers use longest-match, so if `/api/` must stay blocked, add `allow: "/api/public/"`
alongside `disallow: "/api/"`.) Apply the same lists to both the wildcard and AI-bot rules.

---

## 7. WordPress companion module: `epic-agent-api`

Follow the existing pattern exactly (`epic-sample-requests`, `epic-payment-store`): module inside
`epic-woocommerce-suite/modules/`, REST namespace gated by `X-Epic-Secret` + `hash_equals()`,
secret stored via a settings screen under **WooCommerce → Agent API**.

- **Namespace**: `epic-agent/v1`.
- **Routes**:
  - `POST /guard` — body `{ route, clientIp, userAgent, honeypot, payloadKey }`; returns
    `{ allow, remaining, retryAfter }`. Increments a windowed counter; if `honeypot` is non-empty,
    returns `{ allow: false, silent: true }` so the Next.js route returns a fake success without
    persisting.
  - `POST /event` — optional audit append (or fold into `/guard`).
- **Rate-limit store**: WordPress transients keyed by a salted hash of `clientIp + route`, e.g.
  `epic_agent_rl_<hash>`, with a TTL window and integer counter (transients expire on their own;
  no cron needed). Optional custom table `epic_agent_events` for auditing (IP hash, route, UA,
  decision, timestamp; 30-day retention).
- **Proposed limits** (tunable in wp-admin): reads `60/min/IP`; writes `5/hour/IP` and `20/day/IP`;
  order lookup `10/min/IP`; a global write cap (`200/day`) as a blast-radius fuse.
- **Secret env**: `EPIC_AGENT_SHARED_SECRET` (Next.js) ↔ the same value in WP settings.
- **Client IP**: `getClientIp()` (src/lib/public-api/core.ts) prefers platform-set
  `x-real-ip` / `x-vercel-forwarded-for` and only falls back to the LAST `x-forwarded-for`
  hop. A client cannot spoof `x-real-ip` (Vercel overwrites it, verified in production), so
  the rate-limit key can't be evaded by rotating a forged XFF header. The global daily cap
  remains the blast-radius fuse for genuine IP rotation.
- **Attribution**: add optional `source` (and store `user_agent`) to the existing sample /
  wholesale / newsletter routes; default `source: "website"`, public API sends `"agent"`.
  These routes currently ignore unknown fields, so this is additive.

---

## 8. Security, privacy, abuse

- **No auth is intentional** for discovery; abuse is contained by rate limit + honeypot + global
  caps, not by captcha.
- **PII**: sample/quote are leads (name, phone, address) — same data the UI already collects.
  Store as today; tag as agent-sourced. Do not echo PII back in any response.
- **Order lookup**: code-only, no PII in the response, tight rate limit to prevent enumeration
  (codes are random `EPIC-XXXXXX`; accept the residual risk, monitor denied-lookup spikes).
- **Newsletter**: a fully open subscribe endpoint is a list-pollution and email-reputation risk.
  **Recommend double opt-in** (confirmation email) even though generic writes don't use OTP —
  return `202 pending_confirmation` and only add the address on confirm. Flag for decision.
- **Wholesale pricing**: never in any public payload (`stripWholesalePricing()`), including MCP
  and OpenAPI examples.
- **CORS `*`**: lets any web page script call the writes; acceptable for public forms, but log
  origin and keep per-IP limits.
- **Body limits**: cap JSON bodies (e.g. 10 KB) and reject non-JSON content types.
- **Secrets**: only `X-Epic-Secret` and the existing shared secrets are used server-side; never
  exposed to the bot/browser. Keep the existing UI endpoints (Turnstile) untouched.
- **Legal**: update Terms to mention automated submissions and that quote pricing is indicative
  until confirmed by staff.

---

## 9. Environment variables

| Var | Used by | Notes |
|---|---|---|
| `EPIC_AGENT_SHARED_SECRET` | Next.js ↔ WP module | New; paste same value into WooCommerce → Agent API |
| `WC_URL` | existing | Reused as WP base URL |
| (WP settings) | `epic-agent-api` | Rate-limit windows/caps, retention |

Existing secrets (`EPIC_SAMPLE_SHARED_SECRET`, `EPIC_WHOLESALE_SHARED_SECRET`,
`EPIC_NEWSLETTER_SHARED_SECRET`, `EPIC_ORDER_CODES_SHARED_SECRET`) remain unchanged.

---

## 10. Implementation task checklist

**Phase 0 — foundations**
- [ ] `src/lib/public-api/` core: response envelope, error helper, CORS/`OPTIONS`, body-size +
      content-type guard, `stripWholesalePricing()`, `getClientIp` reuse.
- [ ] `src/lib/public-api/guard.ts`: shared-secret client to WP `epic-agent/v1/guard`.
- [ ] `robots.ts`: allow `/api/public/`, keep internal `/api/` and checkout blocked.

**Phase 1 — read API**
- [ ] `GET /api/public/v1/coffee` (filters + pagination, strip wholesale).
- [ ] `GET /api/public/v1/coffee/[slug]`.
- [ ] `GET /api/public/v1/search` + `src/lib/public-api/synonyms.ts`.
- [ ] `GET /api/public/v1/store`.
- [ ] `GET /api/public/v1/services`.
- [ ] `GET /api/public/v1/samples/options` and `/quotes/options`.
- [ ] `GET /api/public/v1/orders/[code]`.
- [ ] `GET /api/public/v1/openapi.json` (single spec object).

**Phase 2 — write API + WP module**
- [ ] WP module `epic-agent-api`: `/guard`, transient rate limiter, settings screen, secret check.
- [ ] Add optional `source`/`user_agent` to existing sample/wholesale/newsletter WP routes.
- [ ] `POST /api/public/v1/sample-requests` (validate + guard + honeypot + forward).
- [ ] `POST /api/public/v1/quote-requests`.
- [ ] `POST /api/public/v1/newsletter-subscriptions` (+ double opt-in decision).
- [ ] Verify staff notification emails still fire and are tagged agent-sourced.

**Phase 3 — MCP**
- [ ] `src/app/api/mcp/route.ts` JSON-RPC: `initialize`, `tools/list`, `tools/call`.
- [ ] 9 tools wired to the same handlers; write tools rate-limited.
- [ ] Smoke test with an MCP client (Claude Desktop / inspector).

**Phase 4 — discovery polish**
- [ ] JSON-LD: `/coffee` `ItemList`; `/wholesale` `Service`; `/visit` opening hours/geo; product
      `additionalProperty`.
- [ ] Extend `public/llms.txt` with the "API for AI agents" section.
- [ ] Optional `/developers` page rendering the OpenAPI spec.

**Phase 5 — hardening & measurement**
- [ ] Tune rate-limit windows/caps from real traffic; verify 429 behaviour + `Retry-After`.
- [ ] Audit table/retention, abuse runbook, alert on spikes.
- [ ] Analytics: log agent-sourced reads/writes + leads (count, top paths, user-agents).

---

## 11. Implementation status (2026-09-18) — DONE

Implemented in full, with three deliberate deviations from the draft, documented here.

**Website (`Product/website/`)**
- `src/lib/public-api/core.ts` — envelope, `{error,code}` errors, CORS/`OPTIONS`,
  `lang` resolution, pagination, 10KB JSON body guard, honeypot + client-IP helpers.
- `src/lib/public-api/coffee.ts` — public `Bean` projection that never emits
  `wholesaleTiers`; filter/search; `minPackPriceVnd`.
- `src/lib/public-api/synonyms.ts` — EN/VI synonym expansion + diacritic-insensitive scoring.
- `src/lib/public-api/queries.ts` — shared query layer (used by REST **and** MCP).
- `src/lib/public-api/forms.ts` — shared validation/submission for the 3 write actions.
- `src/lib/public-api/store.ts` — store/NAP/services/shipping/payment facts.
- `src/lib/public-api/guard.ts` — shared-secret client to the WP guard (fails open).
- `src/lib/public-api/openapi.ts` — OpenAPI 3.1 document.
- Routes under `src/app/api/public/v1/`: index, `coffee`, `coffee/[slug]`, `search`,
  `store`, `services`, `samples/options`, `quotes/options`, `orders/[code]`,
  `openapi.json`, `sample-requests`, `quote-requests`, `newsletter-subscriptions`.
- `src/app/api/mcp/route.ts` — stateless MCP server (initialize/ping/tools/list/tools/call)
  with 9 tools mapping to the same query/form helpers.
- `robots.ts` allows `/api/public/`; `public/llms.txt` documents the API;
  `[lang]/coffee/page.tsx` emits an `ItemList` JSON-LD.
- `.env.example` documents `EPIC_AGENT_SHARED_SECRET`.

**WordPress (`wordpress-plugins/epic-woocommerce-suite/modules/epic-agent-api/`)**
- `/wp-json/epic-agent/v1/guard` (shared-secret gated) → rate-limit verdict.
- Transient-backed windowed limiter (order/min, write/hour, write/day, global/day),
  honeypot short-circuit, and a lightweight `epic_agent_events` audit table
  (30-day retention, hashed IPs, no lead content).
- WooCommerce → Agent API settings screen (secret + limits + recent traffic).
- Registered as a suite module and in activation/deactivation.

**Deviations from the draft**
1. **Per-lead source tagging is aggregate, not per-row.** Rather than editing the three
   existing WP lead endpoints + email templates, agent traffic (route, bucket, verdict,
   UA) is recorded by the guard and shown under WooCommerce → Agent API. The lead itself
   lands in its normal module list. Per-lead "submitted via AI agent" tagging remains a
   possible future enhancement.
2. **Newsletter stays single opt-in** (the existing WordPress behaviour, which already
   sends a thank-you confirmation email). Real double opt-in (a confirm link that gates
   the subscription) would need a token column + confirm route in the newsletter plugin
   and is left as a follow-up.
3. **Acknowledgement references are generated by the website** (`SMP-…`, `QTE-…`), not
   WordPress row ids — so no change to the existing WP response bodies.

**Config note:** until `EPIC_AGENT_SHARED_SECRET` is set on both sides, the guard fails
open and the public API is **not** rate-limited. Set it before launch.

**Ops helpers**
- `scripts/setup-agent-api.sh [--rotate]` — generates the shared secret, writes it to
  `.env`, and prints the WordPress + Vercel paste instructions.
- `scripts/verify-public-api.sh [baseUrl]` — 18-check smoke test (reads, validation,
  CORS, honeypot, MCP handshake, robots) plus a safe rate-limit probe (order lookups,
  no data created).
- `MCP_CLIENT_SETUP.md` — MCP Inspector, Claude Desktop (`mcp-remote`) and generic
  client configs, plus curl examples.
- The WordPress suite ZIP `wordpress-plugins/epic-woocommerce-suite.zip` has been
  rebuilt to include the `epic-agent-api` module for upload.

**Verification (2026-09-18):** `next build` succeeded; all 19 checks in
`verify-public-api.sh` pass against production (https://www.epicroastery.coffee),
including the authoritative direct WordPress guard check (denies after the limit).
`EPIC_AGENT_SHARED_SECRET` is set in Vercel (Production) and the WordPress Agent API,
and the production deployment is live. Note: the site-side rate-limit probe may report
"no 429" from a network with rotating egress IPs (each request is a different key) —
the direct WordPress check is the definitive one.

### 2026-09-19 — café menu + discovery polish (follow-up)
- `GET /api/public/v1/menu` (+ MCP `get_menu`): the café's pour-over board and
  espresso bar with localized tasting notes. **No prices** — `/shop` shows the
  board without pricing, so the markup/API stay true to the visible page.
  Sourced from `src/lib/public-api/menu.ts`; added to the API index, OpenAPI
  (`/menu`, `Menu` schema), `llms.txt`, `verify-public-api.sh` and
  `MCP_CLIENT_SETUP.md`.
- New site-root `GET /catalog.json` — a machine-readable twin of `sitemap.xml`
  (products, articles, pages with per-locale URLs; live price/stock; API/MCP
  endpoints; the café menu), sharing `STATIC_PATHS` with `sitemap.ts` so the
  two cannot drift. `buildCafeMenu` also feeds `/catalog.json`.
- JSON-LD: `/coffee` `ItemList` entries upgraded to full `Product` nodes
  (image + `offers`); `/shop` gained `Menu`; `/visit` rebuilt as an `@graph`
  of `CafeOrCoffeeShop` + roastery `LocalBusiness` (geo, hasMap, payment);
  `/wholesale` gained an `OfferCatalog` of `Service` nodes; product pages
  gained `@id` + `isSimilarTo`.
- Journal as data: `/catalog.json` articles now carry `title`, `excerpt` and
  `category` (via new `getAllPosts(locale)`), and `[lang]/news` emits a `Blog`
  + `BlogPosting` list built from the same featured + grid posts the page
  renders — so the journal index is enumerable without fetching each article.
- `/store` now exposes `cafe.phone`, `cafe.geo`, `cafe.hasMap`, `roastery.geo`
  and `roastery.hasMap`; coordinates moved to shared `CAFE_GEO` / `ROASTERY_GEO`
  constants in `src/lib/seo.ts` so the API and the `/visit` JSON-LD agree.
- `GET /api/public/v1/faqs` (+ MCP `get_faqs`): the five FAQ sets the site
  renders, as structured Q&A. Wired into the API index, OpenAPI, `llms.txt`,
  `verify-public-api.sh` (now 21 checks) and `MCP_CLIENT_SETUP.md`.
- `GET /api/public/v1/news` + `/news/{slug}` (+ MCP `search_news` / `get_news`):
  the journal as JSON — list with `q`/`category` filters and pagination, and
  one article with its HTML body and table of contents (`src/lib/public-api/
  news.ts`), reusing `src/lib/news.ts`. Added a `Journal` OpenAPI tag and
  bumped `verify-public-api.sh` to 23 checks / MCP to 13 tools.
- `GET /coffee/{slug}` now also returns `rating` (approved-review aggregate),
  `reviews` (up to 10 latest) and `faq` (from `buildProductFaq`) — the same
  facts the product page renders and marks up. List endpoint stays lean.
- `/catalog.json` `endpoints` now advertises `/menu`, `/faqs` and `/news`; the
  `llms.txt` label count was corrected and the three unlisted single origins
  (Peru Gesha Honey, Colombia Paraiso, Kenya Nyeri) added, so the doc no
  longer under-states the live catalog.

## 12. Open questions / risks

1. **Newsletter double opt-in** — needs a yes/no. Strongly recommended; otherwise open subscribe
   is spammable and can harm sender reputation.
2. **Client IP trust** — resolved from Vercel's `x-real-ip` (non-spoofable), so per-IP
   limits hold; the global daily cap remains the fuse for genuinely rotating source IPs.
3. **Vercel + in-memory counters** are unreliable across instances — hence the WP durable store.
4. **MCP spec still evolving** — ship it marked experimental and version the endpoint.
5. **Localized product copy** lives in `src/locales/{en,vi}.json` keyed by slug; the public API
   must read from the same source so bot answers match the site.
6. **Order-code enumeration** — mitigated by unguessable codes + tight limits; revisit if abused.
7. **robots.ts longest-match nuance** — confirm the exact allow/disallow combination with a
   crawler test before launch.
8. **Google Maps/Business Profile** — explicitly out of scope; Maps discovery still depends on
   the existing profile, not this API.
