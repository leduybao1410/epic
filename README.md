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

## Checkout & shipping (COD or VietQR, orders in WooCommerce)

The cart now tracks real line items (qty per bean, persisted to `localStorage`) instead of just a click count. `/cart` → `/checkout` → `/checkout/success` is a full pay-on-delivery flow (COD is described first below; VietQR bank transfer is a second payment method with its own flow):

- **Address** — `/checkout` uses cascading Province → District → Ward selects sourced live from GHN's own master-data endpoints (`src/app/api/ghn/*`, backed by `src/lib/ghn.ts`), so the codes sent to GHN are always valid.
- **Live shipping fee** — once a ward is selected, `src/app/api/shipping/fee` calls GHN's fee-calculation API (`service_type_id: 2`, standard nationwide service) and returns it to the page; it recalculates whenever the address or cart changes.
- **Placing an order** — `src/app/api/checkout` recomputes the fee server-side (never trusts the client number), creates a WooCommerce order (`src/lib/woocommerce.ts`, payment method `cod`) as the order-of-record, then creates the actual GHN shipment (`src/lib/ghn.ts`, `payment_type_id: 2`, `cod_amount = subtotal + shipping fee`) and attaches the GHN tracking code back onto the WooCommerce order. If GHN shipment creation fails after the WooCommerce order exists, the order is flagged `on-hold` with a note instead of being lost — the customer still gets a confirmation, and the shop follows up manually.
- **WooCommerce is order-storage only** — the product catalog stays in `src/lib/data.ts`; nothing here reads or writes WooCommerce products. Copy `.env.example` to `.env.local` and fill in `GHN_TOKEN` / `GHN_SHOP_ID` (from your GHN merchant dashboard) and `WC_URL` / `WC_CONSUMER_KEY` / `WC_CONSUMER_SECRET` (from your WordPress site's WooCommerce → Settings → Advanced → REST API).
- **Product weight** — `Bean.weightGrams` in `src/lib/data.ts` currently defaults to 250 (a standard retail bag) for every product, since real per-product weights weren't available yet. Update these with actual weights before relying on the fee calculation in production — GHN's fee tiers are weight-sensitive.
- Before going live, double-check the exact GHN request/response field names against your dashboard's live API docs — `api.ghn.vn/home/docs/detail` is a JS-rendered page that doesn't expose full parameter tables to a plain fetch, so `src/lib/ghn.ts` was written against GHN's publicly documented v2 REST API shape rather than a page-by-page read of that doc.

### VietQR bank transfer — order placed on callback, not on submit

The second payment method at checkout is a VietQR QR code (official NAPAS API, `api.vietqr.vn`/`doc.vietqr.vn` — not the vietqr.io/PayOS hosted-checkout product). This flow is deliberately different from COD's: **no WooCommerce order is created when the customer submits the form.** Instead:

1. `/api/vietqr/checkout` (`src/app/api/vietqr/checkout/route.ts`) recomputes the fee server-side exactly like `/api/checkout` does, generates a short order id, asks VietQR for a dynamic (fixed-amount, single-use) QR via `src/lib/vietqr.ts`, and stashes the cart/address/totals in a pending-order record — nothing is written to WooCommerce yet.
2. The pending record lives in two small tables on the existing WordPress database, via the companion plugin `wordpress-plugins/epic-vietqr-payment` (REST routes this app calls from `src/lib/pendingOrders.ts`) — no external database service. See that plugin's readme for setup.
3. The checkout page (`/checkout/vietqr`) shows the QR and polls `/api/vietqr/status` while the customer pays.
4. `/api/vietqr/webhook` is the **only** place a WooCommerce order gets created for this payment method — VietQR calls it once the transfer clears, the route atomically claims the pending record (so a retried/duplicate webhook delivery can't double-create the order), verifies the amount matches, then creates the order (paid) and a *prepaid* GHN shipment (`payment_type_id: 1`, `cod_amount: 0` — the customer already paid, so GHN must not also collect cash on delivery).
5. Once the webhook succeeds, the checkout page's poll picks up the result and redirects to the same `/checkout/success` page COD uses.

**Credentials — two separate pairs, don't confuse them:** `VIETQR_TOKEN_USERNAME`/`PASSWORD` is the account VietQR itself issues (pattern `customer-<name>-user<n>`) for step 1 of their sandbox test, used outbound (us calling their `/token_generate`). `VIETQR_WEBHOOK_USERNAME`/`PASSWORD` is the username/password *we* chose and sent VietQR's onboarding team, used inbound to authenticate their call into `/api/vietqr/webhook`. Get Token was confirmed working against the sandbox on 2026-08-20.

**Verified end-to-end against the sandbox on 2026-08-20:** Get Token, Generate QR, a full `/api/vietqr/checkout` call (real GHN address + product), and a simulated Test Callback into `/api/vietqr/webhook` all round-tripped correctly, including the pending-order store (`epic-vietqr-payment` plugin) and downstream WooCommerce order + prepaid GHN shipment creation. One bug found in that pass and fixed: VietQR's `qrCode` field is the raw EMVCo payload *text*, not an image, and `qrLink` is a link to VietQR's own JS app page (`text/html`, not an image either) — `generateQr()` in `src/lib/vietqr.ts` now encodes `qrCode` into a real PNG server-side (via the `qrcode` package) and returns it as `qrImage`, which is what the checkout page renders. VietQR's docs are still inconsistent about field-name casing on the webhook payload (see the comments atop `src/lib/vietqr.ts` and `src/app/api/vietqr/webhook/route.ts`); re-check those two files against a real (non-simulated) callback once VietQR sends one.

## Known gaps (see design handoff README for full detail)

- **Wholesale form** — submits client-side only (no request is sent anywhere). Needs a real endpoint.
- **Map** — Visit page still shows the placeholder box from the prototype; swap for a Google Maps/Mapbox embed.
- **Product photography** — bean cards use a striped placeholder; real bag photography is still needed (see design handoff README).
- **Roastery imagery** — `roaster-finest.jpg`, `roaster-epic.jpg`, `roaster-passion.jpg`, `roaster-perfection.jpg` are promotional graphics with baked-in marketing text/logos, not clean photography. They're used as full-bleed hero/gallery images on `/roastery` and `/wholesale`, where their embedded text can clash with the page's own headline copy. Worth swapping for plain photos if available.
