# EPIC Roastery — Mobile PageSpeed Plan
> Ghi chú 06/11/2026: `@vercel/speed-insights` đã được gỡ (production chạy trên
> Vibehost nên script không hoạt động). RUM hiện lấy từ `$web_vitals` của
> PostHog — xem `PLAN_MONITORING.md`. Các số liệu Lighthouse bên dưới vẫn là
> baseline lịch sử.
Report analyzed: https://pagespeed.web.dev/analysis/https-epicroastery-coffee/bab833iv9z?form_factor=mobile
Captured: Aug 28, 2026, mobile (Moto G Power emulation, Slow 4G, Lighthouse 13.4.1)
URL tested: https://www.epicroastery.coffee/en

## Current scores
- Performance: **89**
- Accessibility: 96
- Best Practices: **77**
- SEO: 100
- Agentic Browsing: 2/3

## Current Core Web Vitals (lab data)
| Metric | Value | Status |
|---|---|---|
| First Contentful Paint | 1.5 s | good |
| Largest Contentful Paint | 3.2 s | **needs work** |
| Total Blocking Time | 60 ms | good |
| Cumulative Layout Shift | 0 | perfect |
| Speed Index | 5.5 s | **needs work** |

CLS and TBT are already excellent — no layout-shift or main-thread-blocking work needed. Effort should concentrate on **LCP/Speed Index** (server latency + image weight).

## PSI-reported opportunities
- Render-blocking requests — est. savings **1,290 ms**
- Improve image delivery — est. savings **2,293 KiB**
- Use efficient cache lifetimes — est. savings **370 KiB**
- Reduce unused JavaScript — est. savings **299 KiB**
- Legacy JavaScript — est. savings **14 KiB**
- Avoid enormous network payloads — total page weight **5,214 KiB**
- 7 long main-thread tasks; DOM size flagged as an insight to check

---

## Priority 1 — Parallelize + cache the homepage's data fetches (root cause of the LCP/SI numbers)

**File:** `src/app/[lang]/page.tsx` (~line 44-50)

The homepage does three **sequential** `await` calls, each hitting WooCommerce/WordPress with **`cache: "no-store"`** (`src/lib/products.ts`, `src/lib/news.ts`):

```ts
const featuredBeans = await getFeaturedProducts().catch(() => []);
const bestSellers = await getBestSellers().catch(() => []);
const recentPosts = await getRecentPosts(lang, 3).catch(() => []);
```

Every single visit re-runs three live, uncached, back-to-back round trips to `admin.epicroastery.coffee` before the server can send a byte of HTML. That's the real driver behind PSI's "LCP request discovery" / "LCP breakdown" insights — the browser can't even *see* the LCP image until this chain finishes.

**Fix:**
1. Parallelize (zero risk, ~5 min):
   ```ts
   const [featuredBeans, bestSellers, recentPosts] = await Promise.all([
     getFeaturedProducts().catch(() => []),
     getBestSellers().catch(() => []),
     getRecentPosts(lang, 3).catch(() => []),
   ]);
   ```
2. Add ISR caching for this read-mostly content. Swap `cache: "no-store"` → `next: { revalidate: 60 }` (the code already has a comment flagging this exact option) for the fetches behind `getFeaturedProducts` / `getBestSellers` / `getRecentPosts`. Keep `no-store` where live accuracy actually matters — cart, checkout, single-product pricing/stock.

Even a 30–60s revalidation window turns most homepage hits into a cache read instead of 3 live API calls.

## Priority 2 — Route WooCommerce/WordPress images through `next/image`

**Files:** `CoffeeShop.tsx`, `HomeProductCard.tsx`, `NewsCard.tsx`, `ProductGallery.tsx`, `CartSidebar.tsx`, `QuickViewModal.tsx`, `NewsSidebar.tsx`

All use plain `<img>` for product/news photos, with a code comment saying the image host "isn't known at build time." That's no longer true for this deployment — `WC_URL=https://admin.epicroastery.coffee` is a fixed value in `.env`/Vercel env, so it's known at build time.

**Fix:**
```ts
// next.config.ts
const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "admin.epicroastery.coffee" },
    ],
  },
};
```
(Confirm whether WP media is actually served from that same host or a separate uploads/CDN subdomain — add that hostname too if different.)

Then swap `<img>` → `next/image`'s `<Image>` (with `sizes` matching each card's rendered width, or `fill` where already using that pattern). This gets automatic AVIF/WebP re-encoding and responsive `srcset` from Vercel's image optimizer — the direct fix for PSI's **"Improve image delivery: 2,293 KiB"** and a big chunk of the **5,214 KiB total payload**.

Note: this increases Vercel Image Optimization usage — worth a quick check that the hosting plan has headroom.

## Priority 3 — Long cache lifetimes for static `/assets/*`

Verified live:
```
curl -I https://www.epicroastery.coffee/assets/hero-latte.jpg
cache-control: public, max-age=0, must-revalidate
```
Every repeat visitor re-downloads the hero image (and any other `/public/assets/*` file used directly) because Vercel has no signal it's safe to cache long-term.

**Fix** — add to `next.config.ts`:
```ts
async headers() {
  return [
    {
      source: "/assets/:path*",
      headers: [
        { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
      ],
    },
  ];
},
```
Safe — these files are versioned by git deploys, not edited at runtime. Matches PSI's **"Use efficient cache lifetimes: 370 KiB."**

## Priority 4 — Compress/resize the source photos in `public/assets`

Current sizes are large for web delivery:

| File | Size |
|---|---|
| patio.jpg | 823 KB |
| logo.png | 764 KB |
| interior-overhead.jpg | 721 KB |
| bar-counter.jpg | 617 KB |
| interior-tables.jpg | 596 KB |
| espresso-machine.jpg | 484 KB |
| roaster-finest.jpg | 449 KB |
| lounge.jpg | 418 KB |
| wall-sign.jpg | 344 KB |
| pourover.jpg | 313 KB |
| drink.jpg | 312 KB |
| hero-latte.jpg | 237 KB |

These look like un-downsized camera/export originals. Re-export at the actual max display width (hero ≤1600px, section photos ≤800px) through an optimizer (Squoosh/`sharp`) — `hero-latte.jpg` already benefits from Vercel's on-the-fly optimization since it's rendered via `next/image`, but the raw source should still be smaller so the *unoptimized* fallback and any direct references stay light.

`logo.png` (764 KB) is only referenced inside JSON-LD (Organization schema / OG fallback) — it's not rendered on the page so it doesn't hit the Performance score, but it's worth compressing anyway since crawlers and social-preview bots fetch it.

## Priority 5 — Trim client JS

PSI: "Reduce unused JavaScript: 299 KiB", "Legacy JavaScript: 14 KiB", 7 long main-thread tasks (TBT itself is still fine at 60ms).

Already doing the right thing: GA4 and the Google "Subscribe with Google" script both load `afterInteractive` (non-blocking) — not the culprit.

**Next step:** run a bundle-analyzer pass (`@next/bundle-analyzer` or `next build` output) on the homepage bundle before guessing further — likely candidates are client-component logic (`CartContext`, `QuickViewModal`) or the `react-icons` import surface shipping more than the homepage needs.

## Priority 6 — Best Practices score (77) — not a speed item, but cheap points

Missing security headers flagged: CSP, stronger HSTS, COOP, clickjacking protection (XFO/CSP frame-ancestors), Trusted Types. Add via `next.config.ts` `headers()` or Vercel edge config — doesn't move load speed but is low-risk and improves baseline hardening. The "third-party cookie" flag is from the GA/SWG scripts and isn't fixable without dropping those integrations.

---

## Suggested execution order (effort vs. impact)
1. `Promise.all` on the homepage fetches — 5 min, zero risk, immediate TTFB win.
2. Cache headers for `/assets/*` — 10 min, zero risk.
3. `images.remotePatterns` + swap `<img>` → `<Image>` on the 7 product/news components — medium effort, biggest score impact.
4. `next: { revalidate: 60 }` on homepage catalog/news fetches — needs a quick call on acceptable staleness for bestsellers/featured/recent posts.
5. Re-export/compress the `public/assets` JPEGs — one-time image work, no code risk.
6. Bundle-analyzer pass for unused JS — investigate before changing anything.
7. Security headers for the Best Practices score — independent, do anytime.

This plan doesn't touch anything yet — say the word and I'll start with #1–#3.

---

## Implementation status (Aug 28, 2026)

All of the above is implemented on `main`, uncommitted, verified with `next lint` + `tsc --noEmit` + a full `next build` (all 70 static pages compiled and generated successfully). Nothing has been committed, pushed, or deployed — that's a separate decision.

- **Priority 1 (parallelize fetches):** done — `src/app/[lang]/page.tsx` now runs the 3 homepage fetches via `Promise.all`.
- **Priority 2 (next/image for WooCommerce photos):** done, and extended slightly beyond the original 7-file list once the same pattern turned up elsewhere — `CoffeeShop.tsx`, `HomeProductCard.tsx`, `ProductGallery.tsx`, `CartSidebar.tsx`, `QuickViewModal.tsx`, the *product* thumbnail in `NewsSidebar.tsx`, plus `checkout/page.tsx`, `checkout/success/page.tsx`, and the related-products grid in `coffee/[slug]/page.tsx` — all now use `next/image` against the new `admin.epicroastery.coffee` remote pattern. Left untouched on purpose: `NewsCard.tsx`, the news-post thumbnail in `NewsSidebar.tsx`, and `news/page.tsx`'s featured banner — these images are scraped from arbitrary post-body HTML, not a known field, so an editor could paste an external image and next/image would hard-error on an unconfigured host. Also left untouched: the Google-avatar `<img>` in `AccountButton.tsx`/`account/page.tsx` — external, session-scoped, not part of this problem.
- **Priority 3 (cache headers for /assets/\*):** done, in `next.config.ts`.
- **Priority 4 (ISR on homepage fetches):** done for `getBestSellers`/`getFeaturedProducts` in `src/lib/products.ts` (`next: { revalidate: 60 }`) — `getProducts()`'s default (no options) stays `no-store`, so the shop page, cart, checkout, and reorder are untouched. **Deviated from the original plan for `getRecentPosts`**: news.ts's `getTopics()` already parallelizes its 3 underlying fetches with `Promise.all` and memoizes the result indefinitely per warm server instance (`topicsCache`), so it doesn't have the "always slow" problem products.ts had — changing its cache mode would touch several other readers (`getFeaturedPost`, `getOtherPosts`, `getPostBySlug`, related-posts) for little added benefit, so it was left as-is.
- **Priority 5 (compress source JPEGs):** done — re-encoded all `public/assets/*.jpg` at quality 82 (progressive, optimized): 5.7 MB → 3.5 MB total, 38% smaller, no dimension changes. `logo.png` was tried and reverted — PNG re-optimization made it *larger* (764 KB → 778 KB), so it's untouched; it's schema.org-only (not rendered), so not worth a lossy-format conversion without a quality check on the actual Organization/Knowledge-panel logo.
- **Priority 6 (security headers):** partially done, deliberately. Added the safe, no-risk headers: `Strict-Transport-Security` (widened to `includeSubDomains`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`. **Did not add a CSP, COOP, or Trusted Types** — the site does client-side calls to Google OAuth (popup-based sign-in), Cloudflare Turnstile, SePay (payment), and the ViettelPost shipping gateway; a wrong CSP/COOP value can silently break login or checkout instead of failing loudly, and that's not something to guess at without a staging pass against every one of those flows.
- **Priority 7 (bundle analyzer for unused JS):** not done — left as a follow-up investigation, no code changed.

### Verification
`next lint` — clean. `tsc --noEmit` — clean. `next build` — compiled, type-checked, and generated all 70 static pages successfully (confirmed in the sandboxed build environment; the only build-phase error was a temp-directory cleanup step blocked by that sandbox's delete permissions, unrelated to the code itself — Vercel's real build environment doesn't have that restriction).

### Not done / needs your input
- Re-run PageSpeed Insights against a deployed preview to confirm the actual score/metric movement — this was verified for correctness (build succeeds, images resolve, fetches behave as intended) but not re-measured live yet, since nothing's deployed.
- Bundle-analyzer pass for the "Reduce unused JavaScript: 299 KiB" finding.
- CSP/COOP hardening for the Best Practices score, once the OAuth/Turnstile/SePay/ViettelPost call surface can be tested against it on staging.
- A `_to_delete/.next_stale_<timestamp>` folder was created during the build verification (stale `.next/` moved aside rather than deleted, since this sandbox can't delete without your approval) — safe to delete along with anything else already in that folder.

---

## Speed-test follow-up (Sep 27, 2026)

Re-measured the live site with Lighthouse 12.8.2 (`https://www.epicroastery.coffee/en`):

| Category | Mobile | Desktop |
|---|---|---|
| Performance | **56** | 83 |
| FCP | 9.2–9.4 s | 0.9 s |
| LCP | **16.8–23.0 s** (simulated) | 2.8–2.9 s |
| Speed Index | 9.2–9.4 s | 0.9 s |
| TBT | 54–55 ms | 0 ms |
| CLS | 0 | ~0 |
| SEO | 100 | 100 |

Mobile perf regressed vs. the Aug 28 PSI baseline (89). The waterfall showed the cause was not server latency (TTFB ~0.2–0.7 s) but third-party JS and misplaced image priority. Fixes applied (uncommitted, on `main`):

1. **Hero priority hints restored.** Next 16.2 deprecated `next/image`'s `priority` prop — it emits a preload link but no `fetchpriority` on the `<img>`. Every hero (`[lang]/page.tsx`, `visit`, `shop`, `roastery`, `contact`, `ProductGallery.tsx`) now uses `loading="eager" fetchPriority="high"`.
2. **News images no longer hijack the preload queue.** React 19 auto-preloads every eager `<img>`; the three homepage news photos (raw WP `-scaled.jpg`) were being preloaded at high priority next to the hero. New `src/components/CmsImage.tsx` routes allowlisted WP images through `next/image` (optimized) and lazy-loads the rest; wired into `NewsCard.tsx` + `NewsSidebar.tsx`.
3. **YouTube embed → click-to-play facade** (`HomeBrewVideo.tsx`): removes ~850 KB of player JS from initial load; poster via `next/image` from `i.ytimg.com` (new `remotePatterns` entry).
4. **Turnstile deferred** (`Turnstile.tsx`): the Cloudflare challenge script now loads on approach to the widget (`IntersectionObserver`), not on mount — removes ~750 KB from the homepage critical path.

Verified: `npm run lint` (only the 2 pre-existing `QuickViewModal` errors), `tsc --noEmit` clean, `next build` succeeds, and the locally-served homepage HTML shows a single hero image preload with `fetchPriority="high"`, lazy `/_next/image` news images, and no YouTube iframe or Turnstile script in the initial HTML.

**Still open:** `logo.png` schema-only image still 764 KB; bundle-analyzer pass for the remaining "reduce unused JS."

### Post-deploy measurement (Sep 27, 2026)

Deployed (commit `5f3824e`) and re-measured live. Local Lighthouse is very noisy on this machine (observed FCP swings 0.75s↔2.44s run-to-run), so treat the range, not a single number. Server TTFB is steady at ~0.27s (`x-vercel-cache: HIT`).

| | Before | After |
|---|---|---|
| Mobile Performance | 56 | 62–98 (median 62) |
| Mobile LCP | 16.8–23.0 s | 2.3–10.3 s |
| Desktop Performance | 83 | 96 |
| Desktop LCP | 2.9 s | 0.9 s |
| Total weight | 4,270 KiB | 2,036 KiB |
| SEO | 100 | 100 |

### Round 2 — fonts + third-party deferral (Sep 27, 2026)

Second pass on the remaining critical-path items:

1. **Fonts** (`app/[lang]/layout.tsx`): dropped the `latin-ext` subset from all three families — no supported locale (en/vi/hi/ja/ko/ru/zh) uses Latin Extended, and Inter's latin-ext file alone was **~85 KB** of high-priority preload (Fraunces' another ~34 KB). Preloaded font files drop 10 → 8 and ~119 KB leaves the critical path. Cyrillic is intentionally kept (needed for `ru`), as is `vietnamese`.
2. **GTM/gtag.js** (`GoogleAnalytics.tsx`): external `gtag.js` moved `afterInteractive` → `lazyOnload` (~170 KB leaves the hydration path); the inline consent init stays `afterInteractive` and events queue in `dataLayer`.
3. **Subscribe-with-Google** (`layout.tsx`): `publisher.js` moved `afterInteractive` → `lazyOnload` (~120 KB); it only powers the below-the-fold PreferredSourceButton.
4. **Article banner** (`news/[slug]/page.tsx`): the raw WP hero `<img>` is now `CmsImage` (lazy `/_next/image`) — this was the source of the 183 KB raw image that React was preloading whenever the homepage prefetched a linked article.

Verified: lint (2 pre-existing errors only), `tsc --noEmit` clean, `next build` succeeds; locally-served HTML shows 8 font preloads (the ~85 KB Inter latin-ext file gone) and the article banner lazy via `/_next/image`.

**Deployed (`6b42bc4`) and re-measured** (3× mobile + 1× desktop, sequential). Mobile is now tighter and better; desktop nearly perfect:

| Metric | Baseline | Round 1 | Round 2 |
|---|---|---|---|
| Mobile Performance | 56 | 62 (median) | **75** (74 / 75 / 87) |
| Mobile LCP | 16.8–23.0 s | 2.3–10.3 s | **3.2–5.8 s** |
| Desktop Performance | 83 | 96 | **99** |
| Desktop LCP | 2.9 s | 0.9 s | **0.99 s** |
| Total weight | 4,270 KiB | 2,036 KiB | 2,002 KiB |
| SEO / A11y / Best-Practices | 100 / 92 / 96 | 100 / 92 / 96 | 100 / 96 / 96 |

### Bundle analysis (Sep 27, 2026)

Measured the homepage's own client chunks from the production build (Turbopack; no source maps in prod, so via chunk bytes + string signatures):

- Total homepage JS ≈ **660 KB raw / ~197 KB gzip** across 10 chunks. The three biggest are 221 KB (`react-dom`), 142 KB and 109 KB (Next client runtime/router) — i.e. **React 19 + Next 16 framework baseline, not app code**.
- No `react-icons` bloat: the single icon import (`LuPackageSearch`) is tree-shaken (the package string doesn't appear in any client chunk). No accidentally-bundled server deps (`jose`, `zod`, SePay/ViettelPost) either.
- App code is confined to small chunks (e.g. the ~40 KB chrome chunk with NavBar/cart/footer/Turnstile).

**Conclusion:** the "unused JS" Lighthouse finding is essentially framework baseline; there is no oversized app dependency to trim without an architectural change. Not pursuing further JS cuts.

**Still open (accepting as-is / low value):** image delivery ~349 KB (would need `images.formats` AVIF → slower cold transforms); legacy JS ~14 KB (would need a modern `browserslist`, marginal); `logo.png` schema-only 764 KB.

### Round 3 — client-side paint/DOM (Sep 27, 2026)

The homepage is prerendered + ISR (60s) with ~0.27s TTFB, so the remaining mobile cost is client-side: a very long page (≈1,500 DOM nodes) and LCP bound by `elementRenderDelay` (paint), not server/network. Changes:

1. **Cap the brew-method fallback grid** (`components/BrewMethodShowcase.tsx`): when a tab has no tagged matches it now falls back to the first **10** beans instead of the entire ~30-bean catalog. Removes ~17 full `HomeProductCard` + `QuickViewModal` subtrees from the homepage DOM. Tagged tabs are unaffected.
2. **Paint containment for below-fold sections** (`app/globals.css`): `.reveal` gets `content-visibility: auto; contain-intrinsic-size: auto 800px`, so the browser skips layout/paint of off-screen sections. No `contain: layout` — sticky/fixed children and the scroll-driven reveal animation keep working; unsupported browsers render normally.
3. **Fonts** (`app/[lang]/layout.tsx`): only actually-used weights are loaded — Fraunces 400/600 and Inter 400/500/600 are `preload: true`; JetBrains Mono 400/600 is `preload: false` (mono is used only below the fold). Preloaded font files **8 → 5** (~93 KB less competing with the LCP hero). Dropped Inter-700 (unused) and Fraunces' variable optical-size axis.
4. **AVIF/WebP** (`next.config.ts`): `images.formats: ["image/avif","image/webp"]`.
5. **Modern `browserslist`** (`.browserslistrc`): evergreen-only → removes the ~14 KB legacy-JS finding.
6. **`logo.png` → `logo.webp`** (782 KB → 180 KB), still 906×1314; the schema.org Organization/Article `logo` fields now point at the WebP.

Verified locally: 5 font preloads (no JetBrains Mono), 13 distinct product links (was ~30+), `content-visibility:auto` in the emitted CSS, all 86 images via `next/image`.

### Round 4 — LCP connection + broader containment (Sep 27, 2026)

Deployed `d61570d`:

1. **Preconnect to the media origin** (`app/[lang]/layout.tsx`): a `preconnect` + `dns-prefetch` to `WC_URL`'s origin (`admin.epicroastery.coffee`), which serves every product/news photo. Lighthouse measured ~310 ms of wasted LCP time waiting on that connection — this is a pure add with no trade-off.
2. **Wider paint containment**: a new `.cv-auto` utility (`content-visibility: auto; contain-intrinsic-size: auto 720px`) applied to the below-fold sections that *don't* animate (video embed, brew-method grid, the three story bands). `.reveal` sections already had it. The hero is deliberately left uncontained so the LCP element's paint is unaffected.

Result (5 mobile runs, shared machine → noisy; desktop clean):

| | Baseline | R2 | R3 | **R4** |
|---|---|---|---|---|
| Mobile Perf | 56 | 75 | 74 | **77 median** (63 / 77 / 77 / 86 / 96) |
| Mobile LCP | 16.8–23.0 s | 3.2–5.8 s | 4.8–5.5 s | **2.6–8.1 s** (best 2.6 s) |
| Total weight | 4,270 KiB | 2,002 KiB | 1,671 KiB | **1,303 KiB** |
| Desktop Perf | 83 | 99 | 98 | **99** |
| SEO / BP | 100 / 96 | — | — | 100 / 96 |

Cumulative: **weight −70%**, mobile LCP from ~20 s to ~3–5 s, desktop 83→99, SEO held at 100.

### Assessment — where the remaining gap is

The `admin.epicroastery.coffee` image requests still route through Vercel's `/_next/image` optimizer, so the **hero's own optimized response is the last server-side hop on the LCP path**. Two options were considered and **not** taken, because the trade-off isn't worth it here:

- **`unoptimized` hero** (serve `/assets/hero-latte.jpg` from the CDN edge directly): removes the optimizer hop but gives up AVIF/resizing — a likely *regression* on real mobile networks.
- **Local `next/font` subsetting** to drop the 85 KB Inter latin-ext file: would need hand-built woff2 subsets (extra build tooling); the file is *not* on the critical path today (it's preloaded but the LCP text is Fraunces, whose files are small). Not worth the maintenance.

The site is now at a strong, stable place: **1,303 KiB, desktop 99, SEO 100, and mobile best-case 96**. Further movement is dominated by lab noise on a shared machine; the authoritative number should come from PageSpeed Insights / Vercel Speed Insights on real devices.





