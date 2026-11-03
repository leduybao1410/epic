# Handoff: Epic Coffee Roaster — Marketing Website (Minimal Modern)

## Overview
Same site, same content: Home, Our Coffee (shop), The Roastery, Café & Menu, Wholesale, Visit, plus Cart/Checkout. This supersedes the **"Warm Editorial"** direction (kraft/cream background, Cormorant Garamond serif, color-coded product tags, flat rectilinear geometry) with a **Minimal Modern** direction: neutral near-white/near-black palette, a single grotesk sans typeface, soft rounded geometry, and flat neutral photography placeholders instead of decorative texture.

## About This File
Unlike the original handoff (a standalone `.dc.html` prototype), this direction was designed and implemented **directly in the production codebase** at `Product/website/` (Next.js 16, Tailwind v4, App Router). There is no separate prototype file — the live site *is* the reference. This document records the intent and token values so the pattern can be maintained or extended consistently.

## Fidelity
**High-fidelity, already implemented.** Colors, typography, and component-level radius/spacing described below are live in `Product/website/src`. Copy, product data, cart/checkout logic, i18n, and routing were left untouched — this was a visual-layer restyle, not a content or functionality change.

## What Changed From Warm Editorial

- **Typography**: Cormorant Garamond (display serif) + Archivo (body) + Space Mono → unified on **Inter** for both display and body, **JetBrains Mono** for numerals/labels. No more italic serif accents (hero headline accent word, pull-quote) — replaced with a color/weight change and a left border rule instead of italics.
- **Color**: warm kraft/cream (`#f4efe5`) + brown-black ink (`#221a10`) → cool near-white (`#fafaf8`) + true near-black (`#121212`). Roast-orange accent shifted from `#c25e2e` to a flatter, more saturated `#c2410c`.
- **Product tags**: the 5-color tag-coding system (green/orange/teal/amber/muted per bean type) is gone. Badges are now a single neutral pill (translucent kraft chip, ink text) — the category still reads via label text, not a color legend.
- **Geometry**: the old direction was explicitly flat/rectilinear with zero radius. This direction adds soft rounding throughout — `rounded-full` pills on every button and filter chip, `rounded-2xl` on photography and cards — as the primary "modern" signal.
- **Placeholder art**: the diagonal-stripe placeholder pattern (missing product photography) is replaced with a flat neutral fill (`bg-alt`), keeping the bracketed `[ bag — name ]` label.
- **Dark sections** (café strip, wholesale contact band, roastery CTA): warm dark brown (`#221a10`/`#2c2519`) → flat near-black (`#121212`/`#1c1c1c`), gradient overlays on hero photography shifted from warm brown rgba to neutral black rgba.

## Design Tokens
All defined in `Product/website/src/app/globals.css` under `@theme`, using the **same token names** as before so every component's existing `bg-kraft` / `text-orange` / `border-border`-style className kept working — only the underlying values changed.

**Colors**
- `--color-kraft` (page bg): `#fafaf8`
- `--color-alt` (card/section alt bg, neutral placeholder fill): `#f1f0ec`
- `--color-ink` (primary text/dark elements): `#121212`
- `--color-body`: `#46453f`
- `--color-body-muted`: `#6e6d64`
- `--color-muted` (labels, placeholder text): `#9b9a8e`
- `--color-border`: `#e7e5de`
- `--color-border-strong`: `#d3d1c6`
- `--color-orange` (primary accent — CTAs, prices, links): `#c2410c`
- `--color-orange-dark` (eyebrow labels on light bg): `#9a330a`
- `--color-orange-light` (eyebrow labels / accent word on dark or photo bg): `#ffd9b8`
- `--color-panel` / dark section bg: `#121212`
- `--color-panel-alt` (dark input bg): `#1c1c1c`
- `--color-panel-border`: `#333333`
- `--color-panel-body` (muted text on dark bg): `#c9c7be`
- `--color-cream`: alias of kraft, `#fafaf8`
- Removed: `--color-teal`, `--color-green`, `--color-amber` (the old tag-color set — no longer referenced anywhere)

**Typography**
- Display + body sans: `Inter` (weights 400–700) — replaces Cormorant Garamond + Archivo. Hero H1 down from 92px/font-normal/italic-accent to 80px/font-semibold, no italics.
- Mono/labels: `JetBrains Mono` (weights 400/500/700) — replaces Space Mono, same usage (eyebrows, prices, filter pills, form data).

**Radius** (new — the old direction used none)
- Buttons, filter pills, badges: fully rounded (`rounded-full`).
- Photography, image cards, product cards, form inputs, map placeholder: `rounded-2xl` (`rounded-lg` for small elements like cart thumbnails and inputs).
- `--radius-card: 1rem` / `--radius-pill: 999px` tokens registered for future components.

**Spacing**: unchanged from the original handoff (56px page padding, 76–96px section padding, 16–32px grid gaps) — the pattern change is carried by type, color, and radius, not a new spacing scale.

## Screens — What Changed Per Page

1. **Home** (`src/app/[lang]/page.tsx`): hero gradient neutralized to black; headline no longer italic-accented (color-accented instead); intro pull-quote is a left-border rule instead of italic serif; featured-bean cards get `rounded-2xl` + flat placeholder fill; both CTA buttons are pills.
2. **Our Coffee / Shop** (`components/CoffeeShop.tsx`): filter chips are pills; product cards `rounded-2xl`; tag badges are a single neutral translucent pill instead of 5 solid colors; placeholder art is flat, not striped.
3. **The Roastery** (`roastery/page.tsx`): hero gradient neutralized; process steps now sit in a bordered, softly-rounded card (`rounded-2xl`) instead of a bare top-border rule; gallery images `rounded-2xl`; CTA button is a pill.
4. **Café & Menu** (`menu/page.tsx`): hero gradient neutralized; gallery images `rounded-2xl`. Menu list rows unchanged (still a clean typographic list — already minimal).
5. **Wholesale** (`wholesale/page.tsx`, `WholesaleForm.tsx`): service cards `rounded-2xl`; form inputs `rounded-lg`; submit button and success state styled to match.
6. **Visit** (`visit/page.tsx`): hero gradient neutralized; map placeholder and photo pairs `rounded-2xl`; stray hardcoded hex swapped for tokens.
7. **Cart / Checkout** (`cart/page.tsx` + checkout flow): line-item thumbnail and quantity input `rounded-lg`; checkout CTA is a pill; checkout/payment pages inherit the new tokens automatically (no hardcoded colors there to begin with).
8. **Shared shell** (`NavBar.tsx`, `Footer.tsx`, `LanguageSwitcher.tsx`): "Shop Beans" button (desktop + mobile) is a pill; stray hardcoded hex on nav-link/subtitle/language-switcher text swapped for `text-body` / `text-muted` tokens.

## Verification
- `npm run lint` — no new errors introduced (2 pre-existing `react-hooks/set-state-in-effect` errors remain in `checkout/page.tsx` and `checkout/sepay/page.tsx`, unrelated to this change and present before it).
- `npx tsc --noEmit` — clean, no type errors.
- No hardcoded hex colors remain outside `globals.css` (`grep -rE '#[0-9a-fA-F]{6}' src/**/*.tsx` → 0 results).

## Not Changed
Copy, product/menu data, WooCommerce/ViettelPost/SePay integration, cart and checkout logic, i18n strings and routing, image assets. This was scoped to visual pattern only, per the brief: keep existing photography and copy, change the design language around them.
