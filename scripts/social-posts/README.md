# Social posts (promotions)

Renders the poster artwork and caption for a shop promotion — flash sale,
new arrival, seasonal offer — in the same brand system as the event covers:
dark ink stage, Fraunces / Inter / JetBrains Mono, EPIC orange accents.

The product is the **real bag photo**, cut out of its studio backdrop and
composited on the dark stage. The photo is the shop's own shot; the label facts
still come from the config, so a wrong price or tasting note is caught before
the artwork ships.

Raw shots live in `assets/src/`. The cutouts in `assets/` are generated from
them and committed, so rendering stays offline and reproducible:

```bash
python3 scripts/social-posts/cutout.py \
  assets/src/kenya-kiambu-trio.jpg assets/kenya-kiambu-trio.png --crop 0.82
```

`--crop 0.82` keeps the upper 82% of the height. The poster hides that cut edge
behind the solid price band, so the bags bleed into the footer instead of
floating with a hard line.

When no photo is available, drop `heroPhoto` from the config and the template
falls back to the HTML bag mock (kraft paper + circular label), rebuilt from
`product` in the config.

## Formats

| Format | Size | Use |
| --- | --- | --- |
| `square` | 1200 × 1200 | Facebook feed, Instagram feed, Zalo |
| `portrait` | 1080 × 1350 | Instagram feed (4:5, most screen height) |
| `story` | 1080 × 1920 | Facebook / Instagram story, Reels cover |

The story keeps the bottom ~190 px clear for the platform's reply bar.

## Commands

```bash
node scripts/social-posts/render.mjs                              # all three formats
node scripts/social-posts/render.mjs square                       # one format
node scripts/social-posts/render.mjs --config configs/kenya-flash-sale-2026-11.json
```

Output:

| File | Purpose |
| --- | --- |
| `outputs/social-posts/<basename>/<format>.png` | Review copy, full resolution |
| `outputs/social-posts/<basename>/preview.html` | Contact sheet — open in a browser |
| `outputs/social-posts/<basename>/caption.md` | Ready-to-paste caption |
| `Marketing/Media/images/social/<basename>-<w>x<h>.jpg` | Upload copy, quality 90 |

No npm packages are involved. Chrome and `sips` are the only dependencies, and
the fonts are read from `scripts/name-cards/fonts/`, so rendering is offline.

## Add a promotion

Create `configs/<slug>-<yyyy-mm>.json`:

```json
{
  "slug": "kenya-flash-sale",
  "basename": "kenya-flash-sale-2026-11",
  "photo": "public/assets/roastery-beans-drop.jpg",
  "photoPosition": "center 58%",
  "layout": "photo",
  "heroPhoto": "scripts/social-posts/assets/kenya-kiambu-trio-band.png",
  "badge": "FLASH SALE",
  "eyebrow": "Kenya · Single origin · Túi mẫu 12g",
  "headline": ["Kenya Kiambu", "Kiratina"],
  "subline": "SL28 · SL34 · Washed · 1.650–1.800m",
  "product": {
    "country": "KENYA",
    "region": "KIAMBU KIRATINA",
    "process": "WASHED",
    "variety": "SL 28, SL 34",
    "notes": "Berries, Blackcurrant, Plum, Orange Peel, Hawthorn",
    "roastery": "EPIC COFFEE ROASTERY",
    "address": "49 Ngô Thời Nhiệm, Phường Võ Thị Sáu, Quận 3, Tp. HCM",
    "phone": "0902 308 686"
  },
  "price": { "was": "50.000đ", "now": "15.000đ", "off": "−70%" },
  "stock": { "label": "Chỉ còn", "count": "10", "unit": "gói", "note": "Số lượng có hạn" },
  "cta": "Mua ngay: <em>epicroastery.coffee</em>",
  "url": "https://epicroastery.coffee/vi/coffee/kenya-kiambu-kiratina",
  "qrLabel": "Quét để mua",
  "footline": "Epic Coffee Roastery · 49 Ngô Thời Nhiệm, Q.3 · 0902 308 686",
  "caption": {
    "hook": "⚡ FLASH SALE — …",
    "lines": ["…"],
    "cta": "👉 Mua ngay: https://…",
    "contact": "📍 …\n☎️ …",
    "hashtags": "#EPICCoffee …"
  }
}
```

- `headline` is one string per line. The first line is kraft, the second orange.
- `heroPhoto` is the cutout bag photo, repo-relative. When it is set the poster
  uses the real shot; without it, `layout` (`trio` or `solo`) builds the HTML
  bag mock instead.
- `product` is the label copy. It must match the WooCommerce variation exactly —
  `notes` is the `Hương vị` line, never an invention.
- `cta` accepts inline HTML; wrap the domain in `<em>` for the bright kraft tone.
  The artwork sends people to the shop home, not a deep link, because the
  printed domain stays readable and never breaks.
- `url` is what the QR encodes. Point it at the **product page**, so a scan lands
  on the exact variation. The QR is generated at render time (error correction
  M, 2-module quiet zone) — never paste a QR image made elsewhere.
- `qrLabel` is the small caption under the QR.
- `source` records the product/variation IDs and the date the facts were checked.

## Before rendering: verify the product

The poster is the easiest place to publish a wrong price or a stale stock count.
Read the variation first:

```bash
# via the WordPress MCP: epic-product-mcp/list-product-variations { product_id: 435 }
```

Check that:

1. `price` equals `config.price.now` and `regular_price` equals `config.price.was`.
2. `stock_quantity` matches `config.stock.count`.
3. The label facts (region / process / variety / notes) still match the product.

For the Kenya 12 g sample the source of truth is variation **880** of product
**435** (`epic-kenya-kiambu-kiratina-12g`): 15.000₫ against a 50.000₫ regular
price, 10 in stock, flash-sale metadata `_epic_flash_sale_qty` = 10.

## Publish

`publish.mjs` posts a finished package to the shop's channels. It is a dry run
unless you pass `--publish`, and it re-checks the live variation first, so a
poster that still says 15.000₫ / 10 gói cannot go out after the shop moved on.

```bash
node scripts/social-posts/publish.mjs                        # dry run, every channel
node scripts/social-posts/publish.mjs --channel instagram    # one channel
node scripts/social-posts/publish.mjs --captions-only        # just write the copy
node scripts/social-posts/publish.mjs --publish              # post for real
```

It writes `outputs/social-posts/<basename>/publish/`:

| File | Purpose |
| --- | --- |
| `<channel>.txt` | The caption for that channel |
| `plan.json` | Image + caption as they will be sent |
| `published.json` | Post ids, written only after a real publish |

Channels and their artwork:

| Channel | Image | Notes |
| --- | --- | --- |
| `facebook` | 1200×1200 | Page photo post, binary upload |
| `instagram` | 1080×1350 | Container + publish; the jpg is first uploaded to the WP media library because Instagram needs a public URL |
| `zalo` | 1200×1200 | Short caption, posted to a webhook you own |

Environment (put it in `Product/website/.env`, which the script loads itself):

```bash
META_PAGE_ACCESS_TOKEN=...# Page token with pages_manage_posts + instagram_content_publish
FB_PAGE_ID=...            # Page id
IG_USER_ID=...            # Instagram business account id linked to that Page
WP_URL=https://admin.epicroastery.coffee
EPIC_WP_MCP_USERNAME=...  # already in .env; used to host the IG image
EPIC_WP_MCP_PASSWORD=...
ZALO_WEBHOOK_URL=...      # optional
```

Safety rails: a failed WooCommerce price/stock check aborts the publish
(`--force` overrides), an already-published channel is skipped unless `--force`,
and the token is never printed.

## Website popup

The square export is also the homepage flash-sale popup artwork. Copy it into the
site bundle — the popup reads this exact file, so the shop and the social posts
cannot drift apart:

```bash
cp ../../Marketing/Media/images/social/<basename>-1200x1200.jpg \
   public/assets/promotions/<basename>.jpg
```

Then point `FlashSalePromotionModal` at it (one line, `src/components/`). The
popup is driven by the same `resolveFlashSaleOffer` as the banner, so it
disappears when the promoted packs sell out, and it shows at most once per
visitor per day. Re-export and re-copy whenever the artwork changes.

## Publishing plan

1. **Render and review.** Open `outputs/social-posts/<basename>/preview.html`
   and proof every number against the variation. Do not publish from memory.
2. **Upload the artwork.** Use the 1200 × 1200 JPEG for the feed post and the
   1080 × 1920 for the story. Square and portrait are the same post — pick one
   per channel, do not publish both on the same day.
3. **Caption.** Paste `caption.md`. Keep the product link as the first link; on
   Instagram put the same URL in the bio link, because captions are not
   clickable there.
4. **Scan the QR before posting.** Decode the exported JPEG (or just point a
   phone at the screen) and confirm it opens the right product, not the shop
   home. Re-test on the 1080-wide copy, which is the one people actually see.
5. **Story extras.** Add the link sticker to the product URL and, if the shop
   has one active, the "10 gói" countdown sticker — both are set in the app,
   not in the artwork.
6. **Order of channels.** Facebook Page → Instagram feed → Story. Same day,
   within an hour, so the "chỉ còn 10 gói" claim stays true across channels.
7. **After it sells out.** Do not edit the caption silently. Re-render with
   `stock.count` at 0 and either switch the badge to `SOLD OUT` or archive the
   post, then update the variation stock in WooCommerce.
8. **Recheck in 24 h.** 10 units move fast; if the sale is still live but the
   count changed, re-render before boosting the post.

## Layout notes

- Designed in CSS px at the export size, rendered at 2× and downsampled, so the
  label typography stays crisp.
- The cutout is anchored to the price band with `--bleed`, so it is sized by the
  space the copy leaves rather than by a fixed width. The footer is solid ink and
  hides the crop, which is why the bags appear to run off the bottom edge.
- A short scrim above the rule keeps the bag's bottom edge from meeting the
  price type as a hard line.
- The `FLASH SALE` badge and the QR are a floating stack pinned to the top-right
  corner. They sit outside the flex flow, so the product keeps the full height
  left over by the copy instead of losing ~200 px to a header block.
- On the story the cutout is wider than the canvas, so the side bags bleed off
  both edges — the hero bag and its label stay centred and readable.
- Exact per-format tuning lives in the CSS variables at the top of `promo.html`
  (`--h1`, `--bleed`, `--price`), one block per `data-format`.
