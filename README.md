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

## Checkout & shipping (COD via GHN, orders in WooCommerce)

The cart now tracks real line items (qty per bean, persisted to `localStorage`) instead of just a click count. `/cart` → `/checkout` → `/checkout/success` is a full pay-on-delivery flow:

- **Address** — `/checkout` uses cascading Province → District → Ward selects sourced live from GHN's own master-data endpoints (`src/app/api/ghn/*`, backed by `src/lib/ghn.ts`), so the codes sent to GHN are always valid.
- **Live shipping fee** — once a ward is selected, `src/app/api/shipping/fee` calls GHN's fee-calculation API (`service_type_id: 2`, standard nationwide service) and returns it to the page; it recalculates whenever the address or cart changes.
- **Placing an order** — `src/app/api/checkout` recomputes the fee server-side (never trusts the client number), creates a WooCommerce order (`src/lib/woocommerce.ts`, payment method `cod`) as the order-of-record, then creates the actual GHN shipment (`src/lib/ghn.ts`, `payment_type_id: 2`, `cod_amount = subtotal + shipping fee`) and attaches the GHN tracking code back onto the WooCommerce order. If GHN shipment creation fails after the WooCommerce order exists, the order is flagged `on-hold` with a note instead of being lost — the customer still gets a confirmation, and the shop follows up manually.
- **WooCommerce is order-storage only** — the product catalog stays in `src/lib/data.ts`; nothing here reads or writes WooCommerce products. Copy `.env.example` to `.env.local` and fill in `GHN_TOKEN` / `GHN_SHOP_ID` (from your GHN merchant dashboard) and `WC_URL` / `WC_CONSUMER_KEY` / `WC_CONSUMER_SECRET` (from your WordPress site's WooCommerce → Settings → Advanced → REST API).
- **Product weight** — `Bean.weightGrams` in `src/lib/data.ts` currently defaults to 250 (a standard retail bag) for every product, since real per-product weights weren't available yet. Update these with actual weights before relying on the fee calculation in production — GHN's fee tiers are weight-sensitive.
- Before going live, double-check the exact GHN request/response field names against your dashboard's live API docs — `api.ghn.vn/home/docs/detail` is a JS-rendered page that doesn't expose full parameter tables to a plain fetch, so `src/lib/ghn.ts` was written against GHN's publicly documented v2 REST API shape rather than a page-by-page read of that doc.

## Known gaps (see design handoff README for full detail)

- **Wholesale form** — submits client-side only (no request is sent anywhere). Needs a real endpoint.
- **Map** — Visit page still shows the placeholder box from the prototype; swap for a Google Maps/Mapbox embed.
- **Product photography** — bean cards use a striped placeholder; real bag photography is still needed (see design handoff README).
- **Roastery imagery** — `roaster-finest.jpg`, `roaster-epic.jpg`, `roaster-passion.jpg`, `roaster-perfection.jpg` are promotional graphics with baked-in marketing text/logos, not clean photography. They're used as full-bleed hero/gallery images on `/roastery` and `/wholesale`, where their embedded text can clash with the page's own headline copy. Worth swapping for plain photos if available.
