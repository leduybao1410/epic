# Epic Coffee Roaster — Website

Marketing site for Epic Coffee Roaster, built from the `design_handoff_epic_website/` reference prototype.

## Stack

- [Next.js](https://nextjs.org) (App Router, TypeScript)
- [Tailwind CSS v4](https://tailwindcss.com) — design tokens (colors, fonts) defined in `src/app/globals.css`
- `next/font/google` — Cormorant Garamond (display), Archivo (body/UI), Space Mono (labels/prices)

## Getting started

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Structure

- `src/app/[lang]/` — routes, locale-prefixed: `/:lang` (Home), `/:lang/coffee`, `/:lang/roastery`, `/:lang/menu`, `/:lang/wholesale`, `/:lang/visit`
- `src/components/` — shared shell (`NavBar`, `Footer`, `LanguageSwitcher`), `CartContext` (client-side "add to bag" state), `WholesaleForm`
- `src/lib/data.ts` — bean catalog, menu items, hours, nav items — single source of truth for structural/locale-independent content (prices, origins, ids)
- `src/locales/{en,vi}.json` + `src/i18n/` — translated copy and the i18n plumbing (see below)
- `public/assets/` — photography from the design handoff

## Internationalization (English / Vietnamese)

Ported from the `Barista Collective/website` Remix app's `LanguageSwitcher` pattern, adapted to Next.js App Router:

- **Routing**: every page lives under `src/app/[lang]/`. `src/proxy.ts` (Next.js 16 renamed `middleware.ts` → `proxy.ts`) detects locale for any unprefixed request — `preferred-locale` cookie → `Accept-Language` header → `DEFAULT_LOCALE` (`en`) — and redirects to the prefixed path. `src/app/[lang]/layout.tsx` folds an unsupported `:lang` segment back to the default.
- **Translations**: `src/locales/en.json` / `vi.json`, looked up by dot-notation key (`t("home.hero.title")`). Product/menu names stay constant across locales; only descriptive copy (notes, prose, labels) is translated, keyed by the `id`/`slug` already in `src/lib/data.ts`.
- **Server pages** (Home, Roastery, Menu, Visit, Wholesale) call `getTranslations(lang)` + the `t()` helper directly from `src/i18n/locales.ts`, using the route's own `params.lang` — no client JS needed just to render translated text.
- **Client components** (`CoffeePage`, `WholesaleForm`, `NavBar`, `LanguageSwitcher`) use `useI18n()` (`src/i18n/use-locale.ts`) via `LocaleProvider` (`src/context/LocaleContext.tsx`), set up once in `[lang]/layout.tsx`.
- **`useLocalizedPath()` / `localizePath()`** (`src/hooks/useLocalizedPath.ts`, `src/i18n/paths.ts`) prefix any app path with the active locale for `<Link>`s.
- **Trade-off**: the root layout reads the `x-locale` header (set by the proxy) via `next/headers` to set `<html lang>` correctly, which opts the whole app out of static generation (all routes render dynamically per-request). Acceptable for a small marketing site; a fully static build would mean either a static `<html lang="en">` or accepting a slightly wrong `lang` attribute.

To add a new translatable string: add the key to **both** `en.json` and `vi.json`, then reference it via `t("your.key")` (server pages) or `t("your.key")` from `useI18n()` (client components).

## Checkout & shipping (COD or SePay, orders in WooCommerce)

The cart now tracks real line items (qty per bean, persisted to `localStorage`) instead of just a click count. `/cart` → `/checkout` → `/checkout/success` is a full pay-on-delivery flow (COD is described first below; SePay bank transfer is a second payment method with its own flow):

- **Address** — `/checkout` uses cascading Province → District → Ward selects sourced live from GHN's own master-data endpoints (`src/app/api/ghn/*`, backed by `src/lib/ghn.ts`), so the codes sent to GHN are always valid.
- **Live shipping fee** — once a ward is selected, `src/app/api/shipping/fee` calls GHN's fee-calculation API (`service_type_id: 2`, standard nationwide service) and returns it to the page; it recalculates whenever the address or cart changes.
- **Placing an order** — `src/app/api/checkout` recomputes the fee server-side (never trusts the client number), creates a WooCommerce order (`src/lib/woocommerce.ts`, payment method `cod`) as the order-of-record, then creates the actual GHN shipment (`src/lib/ghn.ts`, `payment_type_id: 2`, `cod_amount = subtotal + shipping fee`) and attaches the GHN tracking code back onto the WooCommerce order. If GHN shipment creation fails after the WooCommerce order exists, the order is flagged `on-hold` with a note instead of being lost — the customer still gets a confirmation, and the shop follows up manually.
- **WooCommerce is order-storage only** — the product catalog stays in `src/lib/data.ts`; nothing here reads or writes WooCommerce products. Copy `.env.example` to `.env.local` and fill in `GHN_TOKEN_DEV`/`GHN_TOKEN_PROD` / `GHN_SHOP_ID_DEV`/`GHN_SHOP_ID_PROD` (from your GHN merchant dashboard — see below) and `WC_URL` / `WC_CONSUMER_KEY` / `WC_CONSUMER_SECRET` (from your WordPress site's WooCommerce → Settings → Advanced → REST API).
- **Product weight** — `Bean.weightGrams` in `src/lib/data.ts` currently defaults to 250 (a standard retail bag) for every product, since real per-product weights weren't available yet. Update these with actual weights before relying on the fee calculation in production — GHN's fee tiers are weight-sensitive.
- **Going to production** — `src/lib/ghn.ts`'s endpoint paths and payload shapes have been verified directly against `api.ghn.vn/home/docs/detail` (Calculate Fee, Create Order, Get Province/District/Ward). GHN staging (`5sao.ghn.dev`) and production (`khachhang.ghn.vn`) are separate accounts with separate tokens/shop IDs, so `.env` holds both sets side by side (`GHN_TOKEN_DEV`/`GHN_TOKEN_PROD`, `GHN_SHOP_ID_DEV`/`GHN_SHOP_ID_PROD`, `GHN_API_BASE_DEV`/`GHN_API_BASE_PROD`) and `IS_PRODUCTION=true`/`false` picks which set `src/lib/ghn.ts` actually reads — flip that one flag rather than hand-editing the base URL. Also set the shop's pickup address under "Quản lý cửa hàng" in the production dashboard; `createShipment` omits `from_*` fields on purpose so GHN falls back to the shop's registered address.

### SePay payment gateway — order placed on IPN, not on submit

The second payment method at checkout is SePay's hosted **Payment Gateway** product (developer.sepay.vn/vi/cong-thanh-toan): the server builds a signed hidden-field form, the customer's browser POSTs it to SePay's checkout page (`pay.sepay.vn`), and the customer pays there by **VietQR bank transfer, NAPAS QR, or Visa/Mastercard/JCB card**. The merchant only needs the one gateway account — no separate per-bank/card integrations. This flow is deliberately different from COD's: **no WooCommerce order is created when the customer submits the form.** Instead:

1. `/api/sepay/checkout` (`src/app/api/sepay/checkout/route.ts`) recomputes the fee server-side exactly like `/api/checkout` does, generates a short order id, builds the signed checkout form via `src/lib/sepay.ts` (HMAC-SHA256 over the order fields with the merchant secret key — see `buildCheckoutForm`, whose signed-field order must match SePay's docs exactly), and stashes the cart/address/totals in a pending-order record. Nothing is written to WooCommerce yet.
2. The pending record lives in two small tables on the existing WordPress database, via the companion plugin `wordpress-plugins/epic-payment-store` (REST routes this app calls from `src/lib/pendingOrders.ts`) — no external database service. This plugin is payment-provider-agnostic — see that plugin's readme for setup.
3. The checkout page (`/checkout/sepay`) shows the order summary and a "Continue to SePay payment" button that POSTs the signed form to SePay's hosted page. When SePay redirects the browser back (`success`/`error`/`cancel`), the page shows the corresponding state and keeps polling `/api/sepay/status`.
4. `/api/sepay/webhook` is the **only** place a WooCommerce order gets created for this payment method — SePay POSTs an IPN to it once the payment clears. The route verifies the `X-Secret-Key` header (the merchant secret key), atomically claims the pending record (so a retried/duplicate IPN can't double-create the order), verifies the amount matches `order.order_amount`, then creates the order (paid). GHN shipment booking is NOT done here — every shipment gets a staff review first (see the epic-ghn-shipping wp-admin plugin), same as COD.
5. Once the IPN succeeds, the checkout page's poll picks up the result and redirects to the same `/checkout/success` page COD uses. The browser redirect is never trusted on its own — the IPN is the only confirmation that counts.

**Credentials:** `SEPAY_MERCHANT_ID`/`SEPAY_SECRET_KEY` come from `my.sepay.vn` → Cổng thanh toán → Thông tin tích hợp (Sandbox tab for testing). The same secret key signs the checkout form AND verifies the inbound IPN (SePay sends it back as `X-Secret-Key`). `SEPAY_CALLBACK_BASE_URL` is optional — it overrides the success/error/cancel return URLs baked into the form (defaults to the production domain; set it to a tunnel/local URL when testing the sandbox flow). `IS_PRODUCTION` picks the sandbox (`pay-sandbox.sepay.vn`) vs production (`pay.sepay.vn`) gateway, the same way it picks GHN's dev/prod credentials.

#### SePay sandbox setup (for testing)

SePay's payment gateway has a **Sandbox** environment fully isolated from Live data — separate merchant credentials, a hosted test checkout page, and no real money involved.

1. Register/activate the payment gateway at `my.sepay.vn` → Cổng thanh toán (sandbox is available without merchant approval; NAPAS/card go-live needs the business dossier, bank-transfer VietQR activates online).
2. On the "Thông tin tích hợp" screen, copy the **Sandbox MERCHANT ID** and **SECRET KEY** into `SEPAY_MERCHANT_ID`/`SEPAY_SECRET_KEY`. The gateway docs' sandbox base URLs are `pgapi-sandbox.sepay.vn` (API) and `pay-sandbox.sepay.vn` (hosted checkout — what this site submits the form to in non-production builds).
3. Set **IPN** (Cổng thanh toán → Cấu hình → IPN) to your publicly reachable endpoint, e.g. `https://your-tunnel/api/sepay/webhook` via `ngrok http 3000`, or a deployed preview URL. The endpoint must return HTTP 200 with `{"success": true}`; SePay retries with backoff on failures.
4. Check out with the SePay method, submit the form, and pay on SePay's sandbox hosted page with a test payment method. Watch the gateway's order/transaction dashboard for the IPN delivery.
5. If the return URLs can't be reached during local testing (the callback URLs default to the production domain), set `SEPAY_CALLBACK_BASE_URL` to your tunnel URL.

**Local-only shortcut:** the dev-only "Test payment →" button on `/checkout/sepay` (also callable directly as `POST /api/sepay/test-payment`) builds a synthetic SePay gateway IPN payload and calls `/api/sepay/webhook`'s own handler in-process — no tunnel, no SePay sandbox call, no internet required. It exercises the real auth + claim + order-creation code path, so it's the fastest way to iterate locally; complete a real sandbox payment on SePay's hosted page once you want to verify the actual SePay → your-server delivery path before going live. Disabled automatically outside `NODE_ENV=development`.

## Account area — Google sign-in + order history

The site has a headless account area (`/account` under any locale) for order history, backed by a companion WordPress plugin (`wordpress-plugins/epic-account-linking`):

- **Google Sign-In** — hand-rolled OAuth 2.0 authorization-code + PKCE (`src/lib/auth.ts`): `/api/auth/google` starts the flow, `/api/auth/google/callback` exchanges the code, verifies Google's ID token server-side (iss/aud/exp + `email_verified` against `GOOGLE_CLIENT_ID`), and mints a JWT session cookie (`epic_session`, httpOnly + SameSite=Lax, signed with `SESSION_SECRET`). `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` come from a Google Cloud "Web application" OAuth client whose redirect URI is `https://<site>/api/auth/google/callback`.
- **Order linking** — the callback upserts the account in the plugin (`POST /accounts`), which auto-links every order whose billing email matches the Google email. Orders placed under a different email can be claimed manually on `/account/claim` by entering the unguessable order code (from epic-order-codes) plus the email/phone used at checkout.
- **Reading history** — `/api/account/orders` + `/api/account/orders/[orderId]` (session-gated proxies to the plugin's shared-secret REST routes) feed the dashboard and order-detail pages with status, payment, COD due, and GHN tracking info. Orders placed while signed in also carry a real WooCommerce `customer_id`.
- **Env**: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` (optional), `SESSION_SECRET`, `EPIC_ACCOUNT_SHARED_SECRET` — see `.env.example`.

## Public API for AI agents (bot-friendly, no auth)

The site exposes a public, unauthenticated JSON API and an MCP server so AI
agents and answer engines can search the live catalog and submit requests
without a captcha. See **`AI_BOT_API_PLAN.md`** for the full design and
`MCP_CLIENT_SETUP.md` for client config.

- REST base: `/api/public/v1` (docs: `/api/public/v1/openapi.json`, index at `/api/public/v1`)
- MCP: `POST /api/mcp` (Streamable HTTP, 9 tools, read + write)
- Routes: `coffee`, `coffee/[slug]`, `search`, `store`, `services`,
  `samples/options`, `quotes/options`, `orders/[code]`,
  `sample-requests`, `quote-requests`, `newsletter-subscriptions`
- Writes are rate-limited + honeypot-protected (no Turnstile). Wholesale
  per-kg pricing is never exposed — the API returns quote-only.
- Discovery: `public/llms.txt`, `robots.ts` explicitly allows `/api/public/`,
  and `/coffee` emits an `ItemList` JSON-LD.

**Setup:** `./scripts/setup-agent-api.sh` generates `EPIC_AGENT_SHARED_SECRET`
and prints where to paste it (website env + WooCommerce → Agent API). Until
both sides match, the guard fails open and writes are **not** rate-limited.
**Verify:** `./scripts/verify-public-api.sh https://www.epicroastery.coffee`.

## Known gaps (see design handoff README for full detail)

- **Wholesale form** — submits client-side only (no request is sent anywhere). Needs a real endpoint.
- **Map** — Visit page still shows the placeholder box from the prototype; swap for a Google Maps/Mapbox embed.
- **Product photography** — bean cards use a striped placeholder; real bag photography is still needed (see design handoff README).
- **Roastery imagery** — `roaster-finest.jpg`, `roaster-epic.jpg`, `roaster-passion.jpg`, `roaster-perfection.jpg` are promotional graphics with baked-in marketing text/logos, not clean photography. They're used as full-bleed hero/gallery images on `/roastery` and `/wholesale`, where their embedded text can clash with the page's own headline copy. Worth swapping for plain photos if available.
