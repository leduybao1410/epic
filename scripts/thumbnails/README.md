# Event thumbnails

Renders the poster image used as the WordPress event cover — the same file the
storefront shows on the `/events` card, in the event hero and as the OG/Twitter
image. Built as real HTML so every event inherits the site's typography
(Fraunces / Inter / JetBrains Mono) instead of a hand-made screenshot.

## Why this exists

`EventCard` and the event hero both render the cover inside an `aspect-square`
frame with `object-contain`. A portrait photo (the first cupping cover was a
729×1024 Facebook upload) therefore letterboxes into two kraft bands and is
unreadable in the 3-column grid. Every cover must be **1:1**.

## Requirements

- Google Chrome (`/Applications/Google Chrome.app`, override with `CHROME_BIN`)
- `sips` (macOS built-in) for the JPEG export
- Network access once per render, for the Google Fonts stylesheet

No npm packages are installed for this.

## Commands

```bash
node scripts/thumbnails/render.mjs                      # square + story
node scripts/thumbnails/render.mjs square               # 1:1 master only
node scripts/thumbnails/render.mjs --config configs/cupping-2026-11.json
```

## Output

| File | Purpose |
| --- | --- |
| `outputs/thumbnails/<basename>/square.png` | Full-resolution review copy |
| `outputs/thumbnails/<basename>/story.png` | Full-resolution review copy |
| `Marketing/Media/images/events/<basename>-1200.jpg` | 1200×1200 upload copy (card + hero + OG) |
| `Marketing/Media/images/events/<basename>-1080x1920.jpg` | Story / Reels cover |

## Adding a new event

1. Add the cover to `configs/<slug>-<yyyy-mm>.json`:

```json
{
  "slug": "monthly-cupping-session",
  "basename": "monthly-cupping-2026-11",
  "photo": "public/assets/pourover.jpg",
  "photoPosition": "center 46%",
  "eyebrow": "CUPPING THÁNG 11 · 4 NGUỒN CÀ",
  "headline": ["Nếm thử cà phê", "đặc biệt"],
  "subline": "Miễn phí · không cần đặt trước",
  "badge": "MIỄN PHÍ · FREE",
  "origins": ["brazil", "ethiopia", "peru", "colombia"],
  "date": "CN 08.11.2026 · 15:00 – 16:00",
  "venue": "Epic Coffee · 49 Ngô Thời Nhiệm, Q.3",
  "recurrence": "Chủ Nhật tuần 2 mỗi tháng",
  "cta": "Đăng ký tại epicroastery.coffee"
}
```

- `photo` is repo-relative; any file in `public/assets` works.
- `headline` is one string per line (first line kraft, second orange).
- `cta` is rendered on the story format only.
- `date` must match the event's `starts_at` in WordPress. Check it with
  `epic-events/get-event` before rendering — the cover is the single easiest
  place to publish a wrong time.

2. Reuse or add a bag in `origins.json`. Each entry is the label artwork colour
   plus the product facts, and the `product` field records which WooCommerce
   slug those facts came from:

```json
"brazil": {
  "country": "Brazil",
  "region": "Cerrado Mineiro",
  "variety": "Yellow Catuaí",
  "process": "Natural",
  "altitude": "800–1.300m",
  "notes": ["Dark cherry", "Toffee"],
  "label": "#0FB4D8",
  "labelInk": "#062A33",
  "labelNote": "rgba(6,42,51,0.78)",
  "product": "brazil-guima-cafe-rodomunho-32248"
}
```

`label` is sampled from the real product photo, and `notes` must be copied from
the product's `Hương vị` line — never invented. If the shop changes a label
colour or a tasting note, update it here too.

## Publishing

1. Upload the square JPEG to the Media Library (`id` is returned):

```bash
set -a; . /Volumes/data/Work/EPIC/admin-dashboard/.env; set +a
curl -sS -u "$EPIC_WP_MCP_USERNAME:$EPIC_WP_MCP_PASSWORD" \
  -X POST "https://admin.epicroastery.coffee/wp-json/wp/v2/media" \
  -H "Content-Disposition: attachment; filename=<basename>-1200.jpg" \
  -H "Content-Type: image/jpeg" \
  --data-binary "@Marketing/Media/images/events/<basename>-1200.jpg"
```

2. Attach it to the event with `epic-events/set-cover`
   (`{ id, expected_revision, image: { attachment_id } }`). Pass the revision
   from `get-event`; the plugin returns the `-1024x1024` variant, which is what
   the storefront uses.

3. The event page revalidates after 5 minutes. Confirm with:

```bash
curl -sS https://epicroastery.coffee/api/public/v1/events?lang=vi | grep -o '"cover_url":"[^"]*"'
```

4. Refresh the Facebook/Instagram preview with the Sharing Debugger — both cache
   the old OG image for hours.

## Layout notes

- Master is designed at 1200×1200 CSS px, rendered at 2× and downsampled, so
  type stays crisp after the JPEG export.
- Bags are 2 rows of 2 on the story format and one row of 4 on the square.
- Story keeps the bottom ~200px clear for Instagram's caption/reply controls.
- On the 330px card only the headline, the date and "four bags in four colours"
  survive; label text is intentionally a hint. Country names become readable
  from the ~600px hero upwards.
