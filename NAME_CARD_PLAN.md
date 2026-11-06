# EPIC Name Card — print build

Status: **built, waiting on real people data** · Last updated: 2026-11-04

## Scope

Physical business card only. **No website page, no vCard download, no QR that
serves a file.** The card is 90 × 55 mm, two sides, with a QR that opens
`epicroastery.coffee`.

The details on a card are personal phone numbers and emails. Keeping them out
of the site tree means there is nothing to index, leak, or let go stale after
someone leaves.

## What exists

Everything lives in `scripts/name-cards/` — see its `README.md` for usage.

| Piece | Where |
|---|---|
| Brand facts + one record per person | `scripts/name-cards/cards.json` |
| Both faces, designed in millimetres | `scripts/name-cards/card.html` |
| Logo lettering extracted from the brand lockup | `scripts/name-cards/assets/`, built by `prepare-logo.py` |
| 300 dpi renderer, QR builder, A4 proof, preview | `scripts/name-cards/render.mjs` |
| Vendored brand fonts (offline rendering) | `scripts/name-cards/fonts/`, `fonts.css` |
| QR decode check (optional, needs opencv) | `scripts/name-cards/verify-qr.py` |

Output per person, under `outputs/name-cards/<slug>/` (gitignored):

- `front.png`, `back.png` — 96 × 61 mm at 300 dpi, bleed included
- `proof.pdf` — A4 landscape, both faces at real size, crop marks, QR destination
- `preview.png` — both faces side by side, for approval only

## Design decisions

- **The logo's EPIC lettering plus the site favicon.** `prepare-logo.py` cuts the
  glyphs from `public/assets/logo.png` (black-on-white → black-with-alpha) and
  copies `public/android-chrome-512x512.png` as the circular badge: the orange
  line-art globe on its dark disc, drawn for small sizes, so it stays legible at
  13 mm where a crop of the detailed lockup would turn to noise. The mark sits
  left of the wordmark — 13 mm front, 10.5 mm back.
- **Two themes, one layout, two logo colours.** Light is kraft paper with
  espresso ink and a single orange rule; dark is the favicon's navy `#06232D`
  flood with its orange `#F89868` type — no invented colours, hierarchy from
  tints of that one ink. The dark card keeps the QR on a white tile (a
  knockout on press) because inverting a QR is not worth the scan failures,
  and needs matte lamination because a dark flood scuffs on uncoated stock.
- **Name at the optical centre, contact fixed at the foot.** The card reads as
  a masthead: brand, person, how to reach them.
- **QR opens the website with print attribution**
  (`?utm_source=namecard&utm_campaign=<slug>`) — the only attribution a printed
  card can carry without a landing page.
- **Background is printed, not bare paper.** The card carries the site's kraft
  cream (`#FAF7F2`) as a flood, so the proof you approve is the card you get.
  Kraft stock is supported but requires removing the background — see README.

## Quality gates in the renderer

- slug, phone, email, language validated before anything renders
- each face must be exactly 1134 × 720 px (300 dpi at 96 × 61 mm)
- the QR in `back.png` is decoded and compared with the intended URL
- module size is reported, with a warning below 0.50 mm
- placeholder records warn in the terminal (no mark on the card)

## Open items

1. **People** — replace the two placeholder records with real names, titles,
   phones, emails, and a language per card. The sample data is fake and the
   renderer warns about it.
2. **Print run** — quantity, shop, stock, and **which theme**. White 350 gsm
   uncoated is the default spec; the dark card needs matte lamination and a
   knockout QR tile.
3. **Logo vector** — the EPIC lettering is now taken from the raster lockup in
   `public/assets/logo.png` (≈650 dpi at printed size, so sharp). A vector
   source would still be better for the grain lines and would let the full
   badge be used at a larger size.
4. **Proof print** — one physical card, scanned on an iPhone and an Android
   before the full run. This is the only check that matters.

## Acceptance criteria

- AC-1 The name, title, phone and email are fully legible at arm's length on a
  physical proof, with no text closer than 3 mm to the trim.
- AC-2 Vietnamese diacritics render correctly on the printed stock — no clipped
  marks above or below the baseline.
- AC-3 Scanning the printed QR with the stock camera app on iOS and Android
  opens `epicroastery.coffee` in the visitor's locale, with `utm_source=namecard`
  in the analytics.
- AC-4 `proof.pdf` prints at 100 % scale with both faces at exactly 90 × 55 mm
  after trimming to the crop marks.
- AC-5 A malformed phone, a duplicate/invalid slug, or an undecodable QR stops
  the render with a non-zero exit instead of producing a printable file.
