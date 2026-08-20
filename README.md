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

### SePay bank transfer — order placed on webhook, not on submit

The second payment method at checkout is a SePay-generated VietQR code — specifically SePay's **bank-sync "Webhooks" product** (developer.sepay.vn: link a real bank account to SePay, and SePay POSTs a webhook whenever a matching transfer lands on it), not SePay's separate hosted "Payment Gateway" checkout product (`pay.sepay.vn`, Merchant ID/Secret, redirect flow) — the bank-sync product is the one that keeps this site's own on-page QR + polling UI, matching the shape of the VietQR flow it replaced. This flow is deliberately different from COD's: **no WooCommerce order is created when the customer submits the form.** Instead:

1. `/api/sepay/checkout` (`src/app/api/sepay/checkout/route.ts`) recomputes the fee server-side exactly like `/api/checkout` does, generates a short order id, builds a dynamic (fixed-amount) QR image URL via `src/lib/sepay.ts` — a plain `qr.sepay.vn/img?...` URL, no API call or auth needed to generate it — and stashes the cart/address/totals in a pending-order record. Nothing is written to WooCommerce yet.
2. The pending record lives in two small tables on the existing WordPress database, via the companion plugin `wordpress-plugins/epic-payment-store` (REST routes this app calls from `src/lib/pendingOrders.ts`) — no external database service. This plugin is payment-provider-agnostic (it was `epic-vietqr-payment` before the switch to SePay; only its name changed, not its logic) — see that plugin's readme for setup.
3. The checkout page (`/checkout/sepay`) shows the QR and polls `/api/sepay/status` while the customer pays.
4. `/api/sepay/webhook` is the **only** place a WooCommerce order gets created for this payment method — SePay calls it once the transfer clears, the route atomically claims the pending record (so a retried/duplicate webhook delivery can't double-create the order), verifies the amount matches, then creates the order (paid) and a *prepaid* GHN shipment (`payment_type_id: 1`, `cod_amount: 0` — the customer already paid, so GHN must not also collect cash on delivery).
5. Once the webhook succeeds, the checkout page's poll picks up the result and redirects to the same `/checkout/success` page COD uses.

**Credentials:** `SEPAY_BANK_CODE`/`SEPAY_BANK_ACCOUNT`/`SEPAY_ACCOUNT_NAME` are the bank account you linked to your SePay account (real one in `my.sepay.vn` → Bank accounts; a separate one in Test mode → Bank accounts for the sandbox, see below). `SEPAY_WEBHOOK_API_KEY` is a value *you* choose on the webhook's Security step in `my.sepay.vn` (Auth method: API Key) — SePay doesn't generate this for you, and it's a different value for a Test mode webhook vs a Live one. `SEPAY_ORDER_CODE_PREFIX` (default `EPIC`) must match the payment-code prefix rule configured at Company → General settings, so SePay's webhook payload actually extracts our order id back out of the transfer content.

#### SePay sandbox setup (for testing)

SePay's dashboard has a **Test mode** that's fully isolated from Live data — a separate sandbox bank account, its own webhooks, and a way to simulate an incoming transfer without a real bank transaction.

1. In `my.sepay.vn`, click **Test mode** in the sidebar (flask icon) or search (Cmd/Ctrl K) for it. A yellow "Test mode: data does not affect Live accounts" banner confirms you're in the sandbox.
2. **Test mode → Bank Accounts → Add New** — pick a bank (any test option, e.g. MBBank) and an account type. ("Replicate from Live" also works if you'd rather mirror your real account's shape.) Put that account's number/bank short-name into `SEPAY_BANK_CODE`/`SEPAY_BANK_ACCOUNT`/`SEPAY_ACCOUNT_NAME` for local dev.
3. **Test mode → Webhooks → Add Webhook**:
   - **URL** — your endpoint. For local dev without a tunnel, you can skip this step entirely and rely on the local `/api/sepay/test-payment` simulation instead (see below); to exercise a *real* SePay → your-server call, you need a publicly reachable HTTPS URL, e.g. via `ngrok http 3000` pointed at `/api/sepay/webhook`, or a deployed preview URL.
   - **Event type** — "All" (or "Money in") is fine for testing.
   - **Security** — pick **API Key**, set it to the same value as `SEPAY_WEBHOOK_API_KEY` in `.env.local`.
   - **Alerts** — optional; Telegram/Slack/Discord notifications on repeated delivery failures.
4. **Test mode → Transactions → Simulate** — pick your test account, type "In", an amount, and a **Content** matching the order id shown on the checkout page (e.g. `EPIC1ABC2D`). Simulating delivers the webhook payload to your configured URL within seconds; check **Test mode → Webhooks → Delivery Logs** for the result.
5. If your endpoint doesn't return `{"success": true}` with HTTP 200/201, SePay retries with Fibonacci backoff — 8 attempts total (immediate, then 1/1/2/3/5/8/13 min), giving up around 33 minutes — and can alert you per the settings above.

**Local-only shortcut:** the dev-only "Test payment →" button on `/checkout/sepay` (also callable directly as `POST /api/sepay/test-payment`) builds a synthetic SePay-shaped webhook payload and calls `/api/sepay/webhook`'s own handler in-process — no tunnel, no SePay sandbox call, no internet required. It exercises the real auth + claim + order-creation code path, so it's the fastest way to iterate locally; use the dashboard **Simulate** flow above once you want to verify the actual SePay → your-server delivery path (headers, retry/alerting behavior, latency) before going live. Disabled automatically outside `NODE_ENV=development`.

**Verified against a real SePay sandbox account on 2026-08-20:** a Test mode bank account (VPBank, `0000000002`) and Test mode webhook (API Key auth) were created in `my.sepay.vn`, pointed at a temporary capture endpoint, and a transaction was simulated via **Test mode → Transactions → Simulate**. The delivered payload confirmed every field name `src/app/api/sepay/webhook/route.ts` expects (`id, gateway, transactionDate, accountNumber, subAccount, code, content, transferType, description, transferAmount, accumulated, referenceCode`), the `Authorization: Apikey <key>` header format, and the `qr.sepay.vn/img?...` URL parameters (`acc`, `bank`, `amount`, `des`, `template`, `holder`) all match this codebase's implementation exactly — no field-name or auth-format changes were needed. SePay's dashboard also confirmed the delivery log shows `200 OK` for that request.

One real bug *was* found and fixed this way: `generateSepayOrderId()` originally emitted a base36 (alphanumeric) suffix, but SePay's payment-code matching (Company/Test mode → Cấu hình) defaults to a **numeric-only** suffix (6-8 digits, e.g. `EPIC11111111`) — an alphanumeric suffix would have silently failed SePay's content-matching in production. It now emits 8 digits.

Local dev's `.env` currently points `SEPAY_BANK_CODE`/`SEPAY_BANK_ACCOUNT`/`SEPAY_ACCOUNT_NAME` at that same Test mode account so `npm run dev` exercises the sandbox — switch these back to the real linked account (and create a separate Live-mode webhook with its own API Key) before going live; see the comment above those variables in `.env`.

This round-trip test did not run the full Next.js app against these real payloads, since `/api/sepay/webhook` would have created a real order in the live WooCommerce store (`WC_URL`) on success — only the pure parsing/auth logic (`extractOrderId`, `verifyInboundWebhook`, `generateSepayOrderId`, the QR URL builder) was exercised directly against the captured payload and headers. Test the full order-creation path with a WooCommerce staging site, or accept a real test order landing in the live store, before doing a true end-to-end run.

## Known gaps (see design handoff README for full detail)

- **Wholesale form** — submits client-side only (no request is sent anywhere). Needs a real endpoint.
- **Map** — Visit page still shows the placeholder box from the prototype; swap for a Google Maps/Mapbox embed.
- **Product photography** — bean cards use a striped placeholder; real bag photography is still needed (see design handoff README).
- **Roastery imagery** — `roaster-finest.jpg`, `roaster-epic.jpg`, `roaster-passion.jpg`, `roaster-perfection.jpg` are promotional graphics with baked-in marketing text/logos, not clean photography. They're used as full-bleed hero/gallery images on `/roastery` and `/wholesale`, where their embedded text can clash with the page's own headline copy. Worth swapping for plain photos if available.
