# EPIC Coffee Roaster — Website V2 "Craft Editorial" Design System

> **Status:** implemented on branch `feat/v2-craft-editorial`.
> **Supersedes:** the "Minimal Modern" direction in `DESIGN_HANDOFF_MINIMAL_MODERN.md`
> (which itself superseded the original "Warm Editorial" direction).
> **Scope of V2:** shared shell (NavBar / Footer / CartSidebar), homepage,
> catalog (`/coffee`) and product detail — plus the shared token + component
> layer everything is built from. Other pages inherit the tokens automatically.

## 1. Intent

EPIC is a specialty coffee roastery with a story — a Đà Lạt farm, a Sài Gòn
roastery and a neighbourhood café, all real. The previous direction was clean
but generic: a single grotesk (Inter) and one flat orange could belong to any
SaaS marketing site. V2 keeps that clarity and adds **craft**: an editorial
display serif, a warm paper-and-espresso palette, and a small, reusable
component vocabulary so every surface reads as one brand.

Design principles:

1. **One accent, used sparingly.** Roast orange (`--color-orange`) marks the
   primary action and the one thing to look at. Everything else is paper,
   espresso or hairlines.
2. **Serif for story, sans for task.** Fraunces carries headings and editorial
   moments; Inter carries UI, body copy and controls; JetBrains Mono carries
   labels, prices and numerals.
3. **Warm, not grey.** Shadows, borders and dark sections are tinted toward
   espresso — never neutral grey, never pure black.
4. **Consistency by construction.** Primitive tokens + a shared component
   layer mean a change lands everywhere at once.
5. **Accessible by default.** Visible focus, reduced-motion support, and
   contrast-checked text are part of the system, not a later pass.

## 2. Design tokens

All tokens live in `src/app/globals.css` under `@theme`. **Legacy token names
are preserved** (`kraft`, `alt`, `ink`, `body`, `orange`, `panel`, …) so every
existing `bg-kraft` / `text-ink` / `text-orange` class keeps working; V2 only
changes their values and adds new ones.

### Color

| Token | Value | Role |
| --- | --- | --- |
| `--color-kraft` | `#faf7f2` | Page canvas — warm paper |
| `--color-alt` / `--color-crema` | `#f2ede4` | Card / section alt surface |
| `--color-foam` | `#efe7d8` | Raised surface on alt |
| `--color-ink` | `#1a1512` | Primary text / dark elements — espresso |
| `--color-espresso` | `#2a211c` | Secondary deep brown |
| `--color-body` | `#4a423a` | Body copy |
| `--color-body-muted` | `#6f6659` | Secondary copy |
| `--color-muted` | `#9c9184` | Labels / placeholder text |
| `--color-border` | `#e8e1d5` | Hairline |
| `--color-border-strong` | `#d6cbb9` | Emphasised hairline / field border |
| `--color-orange` | `#c2410c` | **Primary accent** — CTAs, prices, links |
| `--color-orange-dark` | `#9a330a` | Eyebrows on light, hover |
| `--color-orange-light` | `#f6c9a4` | Accent on dark / photo |
| `--color-gold` | `#8a6d3b` | Secondary craft accent (catalog filters) |
| `--color-panel` | `#1a1512` | Dark section background |
| `--color-panel-alt` | `#262020` | Dark raised surface / input |
| `--color-panel-border` | `#3a322c` | Dark hairline |
| `--color-panel-body` | `#cfc6b8` | Muted text on dark |

Color rules:

- **Never hardcode hex in components.** Reference a token (`text-orange`,
  `bg-panel`, or `var(--color-…)` where a value is needed in JS/inline style).
- One primary action per view: `--color-orange`. Secondary/tertiary actions
  are outline buttons.
- Do not introduce new accent hues (teal/green etc.) — the old tag-color set
  was removed; the catalog filter rows now use only roast/gold/espresso tones.

### Typography

| Token | Family | Use |
| --- | --- | --- |
| `--font-display` | **Fraunces** (variable, opsz) | Headings, hero, pull quotes, editorial |
| `--font-sans` | **Inter** | Body copy, UI, controls |
| `--font-mono` | **JetBrains Mono** | Eyebrows, labels, prices, numerals |

Loaded in `src/app/[lang]/layout.tsx` via `next/font/google` with
`latin + latin-ext + cyrillic + vietnamese` subsets. **Vietnamese is now
included** (the previous Inter setup omitted it even though `vi` is the
primary content language). CJK/Devanagari intentionally fall back to system
fonts (webfont payload would be several MB).

Scale guidance (existing sizes kept, now in the new faces):

- Hero H1: 80px / 1.0, Fraunces semibold.
- Section H2: 40–52px / 1.08, Fraunces normal.
- Card title: 22–27px, Fraunces.
- Body: 15–17px / 1.6–1.8, Inter.
- Eyebrow / label: 12px, 0.16em tracking, uppercase mono.

### Page gutter

Every full-width section uses the same horizontal gutter: **`px-5` (20px) on
mobile → `md:px-14` (56px) from 768px up** (matching the nav). Previously
sections were a flat `px-14`, which left only ~278px of content on a 390px
phone. Drawer/panel padding (cart sidebar, mobile menu) is a separate concern
and stays at `px-6`/`px-7`.

### Radius

| Token | Value | Use |
| --- | --- | --- |
| `--radius-field` | `0.75rem` | Inputs, small controls |
| `--radius-card` | `1rem` | Photography, cards (`rounded-2xl`) |
| `--radius-panel` | `1.25rem` | Large panels |
| `--radius-pill` | `999px` | Buttons, chips, badges |

### Elevation

Warm-tinted, never grey:

- `--shadow-soft` — resting raised surfaces (menus).
- `--shadow-lift` — hover elevation (product cards), the only place a card
  moves on hover.

### Motion

- Easing: `--ease-out-soft` (default), `--ease-spring` (playful pops only).
- Durations: `--transition-duration-fast|base|slow` = 150 / 200 / 320ms.
- House rule: 150–300ms on interaction feedback; springs reserved for cart
  bump / add-pop.

## 3. Component vocabulary

Defined in `globals.css` under `@layer components` so both server and client
components share them without a React boundary.

| Class | Purpose |
| --- | --- |
| `.eyebrow` | Mono uppercase 0.16em label (pair with a `text-…` color) |
| `.btn` | Base button: pill, 13px uppercase, 500 weight, cursor, transition |
| `.btn-primary` | Roast-orange fill — the one primary action |
| `.btn-outline` | Ink outline → fills ink on hover |
| `.btn-outline-light` | Kraft outline on dark → fills kraft on hover |
| `.btn-quiet` | Faint kraft outline on photography |
| `.btn-sm` / `.btn-md` / `.btn-lg` | Size presets (nav / standard / hero) |

See `DESIGN_HANDOFF_MINIMAL_MODERN.md` §"Screens" for the page-level map;
V2 replaces those CTAs with the classes above and swaps the display face.

## 4. Signature elements (the parts people remember)

Three devices carry the V2 personality and are reused deliberately:

1. **Cinematic hero.** Full-bleed and `min-h-[88svh]`, with the headline set in
   Fraunces at `clamp(3.25rem, 8.5vw, 7.5rem)`. Replaces the old fixed 660px
   band so the brand owns the first screen on any device.
2. **Origins ticker (`.marquee-track`).** An endless, seamless band fused to the
   bottom of the hero, populated from the **live catalog origins** (data-driven,
   so it never advertises coffee that isn't sold). Pauses on hover; stops under
   reduced motion. See `src/components/Marquee.tsx`.
3. **Manifesto band.** A dark full-bleed section where "Farm / Roastery / Cup"
   is set at `clamp(3rem, 13vw, 11rem)` with an orange gradient rule — the
   page's loudest typographic moment and the bridge into the quieter intro.

Sections also carry a **progressive scroll-reveal** (`.reveal`): visible by
default, rising + fading where CSS scroll-driven animations are supported and
motion is allowed. No JS, no layout shift, no hidden content in older browsers.

## 5. Accessibility checklist (pre-delivery)

- [x] Visible `:focus-visible` ring on every interactive element (brand orange).
- [x] `prefers-reduced-motion` reduces all animation/transition to ~0ms.
- [x] Light-mode text contrast ≥ 4.5:1 for body copy (espresso on paper).
- [x] No emoji-as-icon; icons are SVG (`react-icons/lu` + inline SVG).
- [x] `cursor-pointer` on all clickable elements (via `.btn`).
- [x] Responsive check at 375 / 768 / 1024 / 1440.
- [ ] Verify runtime in a real browser against the above before shipping.

## 6. What changed (file map)

| File | Change |
| --- | --- |
| `src/app/globals.css` | Full V2 token system, base layer (focus/selection/reduced-motion), `.btn`/`.eyebrow` component layer, warm shadows + motion tokens, marquee + `.reveal` scroll-driven animation |
| `src/app/[lang]/layout.tsx` | Added Fraunces (`--font-serif`); Inter/JetBrains now include `vietnamese`; display font swapped from Inter to Fraunces; theme-color → espresso |
| `src/components/NavBar.tsx` | Track/Shop CTAs use `.btn .btn-outline` |
| `src/components/CartSidebar.tsx` | Line items restructured: thumbnail/title/price + dismiss top-right, labelled **Grind / Roasting / Pack size** rows (`ChipButton` + `OptionRow`), quantity + line total on a bottom rule; item count in the header; empty-state icon + outline CTA; checkout `.btn-primary` |
| `src/components/Marquee.tsx` | **New** — endless origins ticker (server component) |
| `src/app/[lang]/page.tsx` | Cinematic `88svh` hero + origins ticker; new manifesto band; CTAs → `.btn-*`; `.reveal` on intro/mosaic/featured/news |
| `src/components/HomeStoryBand.tsx` | CTAs → `.btn-*`; eyebrow → `.eyebrow`; `.reveal` |
| `src/components/HomeProductCard.tsx`, `src/components/CoffeeShop.tsx` | Cards get `group-hover:shadow-lift`; filter accents moved to brand tokens; eyebrow → `.eyebrow` |
| `src/app/[lang]/coffee/[slug]/page.tsx` | Origin eyebrow → `.eyebrow`; gallery pinned `lg:sticky lg:top-24` while the description scrolls; related-product cards aligned to the catalog (square, `object-contain` on black, hover lift) |
| `src/components/ProductPurchase.tsx` | Primary CTA hover → `bg-orange-dark` (matches `.btn-primary`) |

## 7. Verification

- `npm run build` — clean (all routes compile, Fraunces/Inter/JetBrains fetch OK).
- `npm run lint` — no new errors; the 2 `react-hooks/set-state-in-effect`
  errors in `QuickViewModal.tsx` are pre-existing and unrelated.

## 8. Not changed

Copy, product/menu data, cart/checkout logic, WooCommerce/ViettelPost/SePay
integration, i18n strings and routing, image assets. V2 is a visual/system
layer only.
