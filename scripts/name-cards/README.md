# EPIC name cards — print kit

Physical business cards only: **90 × 55 mm, 3 mm bleed, two sides**. There is
deliberately no web version of these cards — the details are personal phone
numbers and emails, and they do not belong in a crawlable site tree.

| | |
|---|---|
| Trim | 90 × 55 mm |
| Art with bleed | 96 × 61 mm (3 mm each side) |
| Safe margin | 3 mm inside trim (content sits at 4 mm) |
| Resolution | 300 dpi → 1134 × 720 px per face |
| Colour | RGB PNG + A4 proof PDF; the printer converts to CMYK |
| QR | 22 mm, error correction M, quiet zone 2 modules, encoded with print attribution |
| Fonts | Fraunces, Inter, JetBrains Mono — vendored in `fonts/`, rendered offline |

## Files

| File | Role |
|---|---|
| `cards.json` | Source of truth: brand facts + one record per person |
| `card.html` | The two faces, in millimetres. Never edit per person |
| `render.mjs` | Renders QR, screenshots both faces at 300 dpi, builds the proof PDF and the approval preview |
| `prepare-logo.py` | One-off: extracts the EPIC wordmark from the lockup and copies the favicon badge |
| `assets/epic-wordmark.png` | The logo lettering used on both faces |
| `assets/epic-wordmark-accent.png` | Same silhouette, logo orange — the dark card |
| `assets/epic-badge.png` | The favicon badge used left of the wordmark |
| `fetch-fonts.mjs` | One-off: downloads the three faces into `fonts/` and writes `fonts.css` |
| `verify-qr.py` | Decodes the QR out of the rendered back (needs `opencv-python`; skipped if absent) |
| `fonts/`, `fonts.css` | Generated, committed, so rendering never touches the network |

## Make a card

1. Add a record to `cards.json`:

   ```json
   "lan": {
     "name": "Nguyễn Thị Lan",
     "title": "Trưởng phòng Bán sỉ",
     "phone": "+84 90 123 4567",
     "email": "lan@epicroastery.coffee",
     "lang": "vi"
   }
   ```

   - `slug` (the key) must be lowercase, ≤ 12 characters. It is encoded in the
     QR, and a longer slug makes the QR denser and harder to scan.
   - `lang` is `vi` or `en` and only changes the back label
     (`QUÉT ĐỂ TRUY CẬP` / `SCAN TO VISIT`).
   - `phone` is printed as typed. Store the international form
     (`+84 90 123 4567`), not the local trunk form.
   - `theme` is optional: `"light"` (default) or `"dark"`. A dark card is
     the favicon's navy and orange, written to `outputs/name-cards/<slug>-dark/`.
   - `"placeholder": true` marks a record that still carries sample contact
     details. It does not change the card — it only prints a warning in the
     terminal. Remove the flag once the real details are in.

2. Render:

   ```bash
   npm run name-cards -- --card lan             # one card, light
   npm run name-cards -- --card lan --theme dark # the dark variant
   npm run name-cards                            # every card
   npm run name-cards -- --list                  # what is configured
   ```

   `--theme` overrides the record's `theme`. `--keep-tmp` leaves the generated
   HTML and Chrome profiles in place when debugging the template; they are
   ~30 MB per card and are deleted otherwise.

3. Look at `outputs/name-cards/<slug>/preview.png`. If it is right, send
   `proof.pdf` (or the two PNGs) to the printer.

Outputs land in `outputs/name-cards/<slug>/` (gitignored, always regenerated):

| File | Use |
|---|---|
| `front.png`, `back.png` | 300 dpi print files, bleed included, **no crop marks** |
| `proof.pdf` | A4 landscape, both faces at real size with crop marks and the QR destination — what a shop proofs from |
| `preview.png` | Both faces on a neutral ground — for approval, not for print |

The renderer refuses to finish if:

- the phone, email, slug or language is malformed;
- a face does not come out at exactly 1134 × 720 px;
- the QR in `back.png` does not decode, or decodes to something other than the
  intended URL (when `opencv-python` is installed).

## Light and dark

`--theme` (or `theme` on a record) switches the whole card. The layout is
identical; only the palette and the wordmark asset change.

| | Light | Dark |
|---|---|---|
| Paper | `#FAF7F2` kraft | `#06232D` favicon navy |
| Type | `#1A1512` ink | `#F89868` favicon orange, tinted for secondary |
| Accent rule | `#C2410C` orange | `#F89868` orange |
| Wordmark | `epic-wordmark.png` | `epic-wordmark-accent.png` |
| Badge | favicon | favicon (its dark disc melts into the ground, leaving the orange line art) |
| QR | direct on paper | on a `#FAF7F2` tile with 2.4 mm padding |

Three things matter for the dark card on press:

1. **The QR tile is a knockout.** Cream cannot be printed over an espresso
   flood without an opaque white underprint — it would come out muddy and the
   QR would lose contrast. Tell the shop to leave that rectangle unprinted so
   the paper shows. The QR itself is still black on light, which is the only
   orientation phone scanners handle reliably; do not invert it.
2. **A near-black flood scuffs.** On uncoated stock it shows fingerprints and
   edge wear. Specify matte lamination (or soft-touch) on the dark variant.
3. **The dark palette is only two inks.** `#06232D` and `#F89868`, both taken
   from the favicon; secondary text is a tint of the same orange
   (`color-mix`), which is what a press does anyway. No third colour exists to
   drift, and the badge's disc disappears into the ground so only its orange
   ring and line art show.

## The QR

Every card carries one QR that opens the website — never a file download, so a
scan works on a stranger's phone with nothing installed:

```
https://www.epicroastery.coffee/?utm_source=namecard&utm_campaign=<slug>
```

Root path on purpose: the site's `proxy.ts` resolves the visitor's locale and
redirects to `/en`, `/vi`, … so the QR survives locale changes. The campaign
parameter is the only attribution a printed card can carry, so keep the slug
stable once cards are in the wild — changing it orphans the printed stock.

At 22 mm the module size is printed in the render summary. Below 0.50 mm/module
the renderer warns: shorten the slug or stop, because the card will not scan
reliably on uncoated stock.

## Print instructions

Give the shop `proof.pdf` plus this spec:

> **Danh thiếp EPIC — 2 mặt, 90 × 55 mm**
>
> - Giấy: 350 gsm trắng mờ (uncoated) — hoặc kraft nhạt nếu in được, xem ghi chú
> - Kích thước thành phẩm: 90 × 55 mm · bleed 3 mm (file 96 × 61 mm)
> - In 4/4 (CMYK), cán mờ **không** bóng, không UV, không foil
> - Màu nền: kem rất nhạt `#FAF7F2` — in phủ toàn bộ, không để trắng giấy
> - Chữ nhỏ dùng black 100K, không dùng rich black (tránh lệch màu khi in)
> - Màu nhấn: cam `#C2410C`
> - Xuất PDF/PNG từ file gốc, **không tự động tăng sắc nét, không nén lại ảnh**
> - Mã QR phải quét được bằng camera điện thoại sau khi in — vui lòng test 1 bản proof trước khi in hàng loạt

English equivalent:

> Two-sided 90 × 55 mm card, 3 mm bleed, 350 gsm uncoated white stock, 4/4 CMYK,
> matte finish, no foil/UV. Background is a very light cream (`#FAF7F2`),
> printed full bleed — do not leave it as bare paper. Small type at 100K black,
> not rich black. Accent orange `#C2410C`. Do not re-compress the supplied
> images. Proof one card and scan the QR on a phone before the full run.

If you print on kraft stock instead, delete the paper background (`.card`
background and `--paper`) so paper shows through — but then the QR's quiet zone
is the kraft, and you must re-check contrast on the proof.

## Common changes

| Want | Change |
|---|---|
| Bigger/smaller name | `--pt` multipliers in `.name` / `.title` in `card.html` |
| Move the contact row | `.contact` padding in `card.html` |
| Different QR size | `QR_MM` in `render.mjs` (keep ≥ 20 mm) |
| Change the website URL or attribution | `qrUrl` in `render.mjs`; all cards regenerate together |
| Change brand facts (hotline, address, tagline) | `brand` block in `cards.json` |
| Add a language | `LABELS` in `render.mjs` + `lang` on the record |
| Re-crop the logo | edit `CROP` in `prepare-logo.py`, then run it |
| Resize the logo | `--mm` width in `.logo` (front) and `.back-mark` (back) in `card.html` |
| Change the dark palette | `html[data-theme="dark"]` variables at the top of `card.html` |
| Re-download fonts | `node scripts/name-cards/fetch-fonts.mjs` |

## The logo

Two pieces, both taken from the site's own files by `prepare-logo.py`:

**The wordmark** — the EPIC glyphs, cropped out of the illustrated lockup
(`public/assets/logo.png`) to a measured box and converted from "black on
white" to "black with alpha" via luminance, so the white grain lines inside the
letters show the card instead of a white plate. 615 × 260 px, used at 24 mm on
the front (≈650 dpi) and 14 mm on the back.

**The badge** — the site favicon (`public/android-chrome-512x512.png`), copied
byte-for-byte. It is the orange line-art globe on its dark disc: already
circular, already drawn to survive small sizes, and a completely different
drawing from the lockup's detailed illustration — which is why it works at
13 mm where a crop of the big globe turns to noise.

The badge is 13 mm on the front (left of the wordmark) and 10.5 mm on the back.
Below ~9 mm the orange line work starts to close up — that is the floor.

On the dark card the badge's `#06232D` disc nearly merges with the espresso
ground, leaving the orange ring and line art floating — it reads as an engraved
emblem rather than a sticker, which is why the dark version keeps it as-is.

The dark card also gets a second copy of the same wordmark filled with the
favicon orange `#F89868` (`epic-wordmark-accent.png`), produced from the same
alpha mask so the two can never drift apart.

The badge carries two colours that are not site tokens: `#06232D` (disc) and
`#F89868` (lines). They come from the favicon, so the badge is the one place on
the card where the palette leaves kraft/espresso/orange. If that ever needs to
match the card exactly, recolour the favicon and re-run `prepare-logo.py` — the
layout does not change.

If a vector wordmark ever arrives, replace the `<img>` pair with an inline SVG
and the layout stays put.

## Notes

- `cards.json` ships with two **placeholder** records (`lan`, `vy`) covering the
  Vietnamese and English layouts and a long name. Their phone numbers and emails
  are fake — the renderer warns about them on every run. Replace the details and
  drop the `placeholder` flag before any real print run.
- The card carries the logo's **EPIC lettering**, not a redraw: it comes from
  `public/assets/logo.png` and is prepared by `prepare-logo.py`. The tracked
  `COFFEE ROASTER` line beneath is the site header's pattern, sized so its
  width matches the lettering exactly.
- Chrome is required (`CHROME_BIN` overrides the default macOS path). The
  renderer is the same headless-Chrome pattern as `scripts/thumbnails`.
