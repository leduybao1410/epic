# WooCommerce coffee taxonomy plan (categories, tags, attributes)

Store: `admin.epicroastery.coffee` (WooCommerce REST API, read on 2026-08-20)

## ✅ Status: implemented on 2026-08-20

The data fix and the full taxonomy below are now live in WooCommerce. Summary of what changed:

- **Robusta Natural (product 13) fixed** — region confirmed as **Bảo Lộc** (per `EPIC_Shopee_Descriptions_10SP.docx`, the newer source pulled from the master data sheet), description rewritten to match ("Natural process", flavor Chocolate/Brown Sugar/Cocoa/Spicy, brew Phin/Espresso), SKU restored to `epic-robusta-natural`.
- **Categories**: created "Cà Phê Nguyên Chất" (id 17) and "Cà Phê Blend" (id 18) under the existing "Cà Phê" (id 16). Every product kept in the parent category *and* got its subcategory — confirmed `GET /products?category=16` still returns all 10 products, so `src/lib/products.ts`'s `getProducts()` is unaffected.
- **Attributes**: created 5 global attributes — Loại hạt/Variety, Quốc gia/Country, Vùng trồng/Region, Độ cao/Elevation, Sơ chế/Process — each with the terms from section 3b, using exact elevation ranges (not banded).
- **Tags**: created 27 flavor-note tags + Everyday/Signature tier tags, assigned per product from each description's "Hương vị" line.
- All 10 products updated with categories + attribute values + tags per the table in section 4 below (now reflects what was actually applied, including Robusta Natural's corrected region).

See section 6 for what's *not* done yet — the Next.js frontend doesn't read any of this yet.

## 1. Current state

All 10 published coffee products sit in a single flat category, **"Cà Phê"** (id 16), with **zero tags and zero attributes** defined anywhere in the store. Every distinguishing fact about a bean — variety, country, region, elevation, process — lives only inside the free-text product description, and is duplicated by hand in the Next.js codebase (`src/lib/products.ts`'s `CATALOG_COPY`/`FALLBACK_NOTES` maps), which is why a new WooCommerce product doesn't get an "origin" chip on the site until someone also edits code. Adding this info as real WooCommerce taxonomy fixes that at the source and unlocks filtering by variety/country/elevation for the storefront.

## 2. Data audit — what the descriptions actually say

| # | Product (slug) | Variety | Country | Region | Elevation | Process | Structure | Current "tag" in code |
|---|---|---|---|---|---|---|---|---|
|13|`robusta-natural`|Robusta|Vietnam|Cầu Đất *(title)* ⚠|600–1000m *(unconfirmed)*|Natural *(title)* ⚠|Single origin|EVERYDAY|
|14|`arabica`|Arabica|Vietnam|Lâm Đồng|1000m+|Washed|Single origin|SINGLE ORIGIN|
|15|`robusta-honey`|Robusta|Vietnam|Bảo Lộc|600–1000m|Honey|Single origin|SIGNATURE|
|16|`peru-cajamarca-jaen`|Arabica (mixed varieties)|Peru|Cajamarca (Jaén)|1750–2000m|Washed|Single origin|SINGLE ORIGIN|
|17|`brazil-guima-cafe-rodomunho-32248`|Arabica (Yellow Catuai)|Brazil|Cerrado Mineiro|800–1300m|Natural|Single origin|SINGLE ORIGIN|
|18|`ethiopia`|Arabica (Heirloom)|Ethiopia|Yirgacheffe|1700–2000m|Washed|Single origin|SINGLE ORIGIN|
|19|`daily-muse-blend`|Arabica + Robusta|Vietnam|—|600m+|mixed|Blend (50/50)|BLEND|
|20|`sweet-love-blend`|Arabica + Robusta|Peru + Vietnam|—|600m+|mixed|Blend (50/50)|BLEND|
|21|`cozy-blend`|Arabica + Robusta|Brazil + Vietnam|—|600m+|mixed|Blend (50/50)|BLEND|
|22|`gentle-brew-blend-4`|Arabica only|Brazil + Peru|—|800m+|mixed|Blend, arabica-only (50/50)|BLEND|

**⚠ Data quality issue found (fixed):** product 13's title said *"Robusta Cầu Đất — Natural Process"*, but its short/long description was a copy-paste of product 15's Robusta Honey text ("Bảo Lộc" + "sơ chế theo phương pháp Honey"). The user's own source docs disagreed on the region too (`EPIC_Shopee_Product_Structure.docx` said Cầu Đất per the cupping sheet; `EPIC_Shopee_Descriptions_10SP.docx`, newer, said Bảo Lộc per the master price/data sheet). User confirmed **Bảo Lộc** — description rewritten accordingly (see Status section above).

## 3. Recommended taxonomy split

WooCommerce gives three different tools; using the right one for each fact matters for how filtering ends up working:

- **Categories** (hierarchical, one primary home per product) → keep for the **Single Origin vs Blend** split, since that's already the site's main shop-page filter (`coffeeFilters` in `src/lib/data.ts`) and is naturally a "which shelf is this on" fact.
- **Attributes** (global `pa_*` taxonomies, multi-value, built for the "Filter Products by Attribute" widget/block) → use for the faceted, cross-cutting axes the request calls out: **Variety** (Arabica/Robusta), **Country**, **Elevation**, **Process**. These support multiple values per product, which blends need (e.g. Arabica *and* Robusta on one item).
- **Tags** (flat, freeform) → use for **flavor notes** (Chocolate, Caramel, Fruity, Honey, Citrus...) already listed under "Hương vị" in every description, and optionally the existing marketing tier (**Signature** / **Everyday**) that's currently baked into `BeanTag` in code.

### 3a. Categories

```
Cà Phê (existing, id 16 — keep as the parent/shop root)
 ├─ Cà Phê Nguyên Chất (Single Origin)   → products 13–18
 └─ Cà Phê Blend (Blend)                  → products 19–22
```

**Technical caveat (checked against the code):** `src/lib/products.ts` fetches the shop's product list with `category=${PRODUCT_CATEGORY_ID}` (defaults to `16`, i.e. "Cà Phê"), and WooCommerce's REST `category` filter matches an **exact** term id — it does **not** automatically include a subcategory's products. If products get moved *out of* "Cà Phê" and *into* only the new subcategories, `getProducts()` will return nothing and the shop page breaks. Two safe options:
1. Assign each product to **both** "Cà Phê" (parent, unchanged) **and** its new subcategory — cheapest, no code change.
2. Change `PRODUCT_CATEGORY_ID`/the query to pass both subcategory ids (or switch to a tag-based or attribute-based filter) — more correct long-term, needs a one-line code change in `getProducts()`.
Recommend (1) for the initial rollout, (2) as a follow-up once the subcategories are live and proven.

### 3b. Attributes (Products → Attributes in wp-admin)

| Attribute (slug) | Terms | Notes |
|---|---|---|
| Loại hạt / Variety (`pa_variety`) | Arabica, Robusta | Multi-select per product — blends get both terms |
| Quốc gia / Country (`pa_country`) | Vietnam, Brazil, Peru, Ethiopia | Multi-select — blends of two countries get both |
| Vùng trồng / Region (`pa_region`) | Lâm Đồng, Bảo Lộc, Cầu Đất, Cerrado Mineiro, Cajamarca, Yirgacheffe | Optional — more granular than country, skip for blends |
| Độ cao / Elevation (`pa_elevation`) | see decision below | |
| Sơ chế / Process (`pa_process`) | Washed, Honey, Natural | Blends can carry both parents' processes, or be left blank |

**Open decision — elevation as exact ranges vs bands:** the catalog only has 4 distinct stated ranges (600–1000m, 800–1300m, 1000m+, 1700–2000m/1750–2000m). Two options:
- **Exact ranges as terms** (recommended) — keeps the marketing copy's precision, only ~5 terms total, no ambiguity.
- **Banded** (e.g. "Under 1000m" / "1000–1500m" / "1500m+") — fewer filter buttons, but product 17 (Brazil, 800–1300m) straddles the first two bands and would need a judgment call on which band to file it under.

### 3c. Tags

- Flavor-note tags, one per note already listed in each description's "Hương vị" line (Chocolate, Caramel, Honey, Citrus, Fruity, Vanilla, Hazelnut, Green Tea, Nutty, Apricot, Lime, Cherry, Toffee, Plum, Butter, Peanut Butter, Raisin, Red Apple). Reuse the same tag across products that share a note — this is what makes tags useful for "show me other chocolatey beans" cross-sell.
- Optional: port the existing `EVERYDAY` / `SIGNATURE` marketing tier from `BeanTag` into tags too, so it's queryable in wp-admin rather than only living in code. (`SINGLE ORIGIN` / `BLEND` values of `BeanTag` become redundant once section 3a's categories exist.)

## 4. Per-product assignment (now live in WooCommerce)

| Product | Category | Variety | Country | Elevation | Process | Tier tag | Flavor tags |
|---|---|---|---|---|---|---|---|
| Robusta Natural | Single Origin | Robusta | Vietnam | 600–1000m | Natural | Everyday | Chocolate, Brown Sugar, Cocoa, Spicy |
| Arabica (Lâm Đồng) | Single Origin | Arabica | Vietnam | 1000m+ | Washed | — | Baked, Caramel, Citrus, Nutty |
| Robusta Honey (Bảo Lộc) | Single Origin | Robusta | Vietnam | 600–1000m | Honey | Signature | Caramel, Honey, Nutty, Chocolate, Fruity |
| Peru — Cajamarca Jaen | Single Origin | Arabica | Peru | 1750–2000m | Washed | — | Red Apple, Hazelnut, Chocolate, Green Tea, Butter |
| Brazil — Guima Cafe Rodomunho | Single Origin | Arabica | Brazil | 800–1300m | Natural | — | Dark Cherry, Vanilla, Poached Apples, Toffee, Mirabelle Plums |
| Ethiopia (Yirgacheffe) | Single Origin | Arabica | Ethiopia | 1700–2000m | Washed | — | Apricot, Lime, Tea, Medium Acid |
| Daily Muse Blend | Blend | Arabica, Robusta | Vietnam | 600m+ | — (unspecified, left blank) | — | Peanut Butter, Raisin, Chocolate, Caramel |
| Sweet Love Blend | Blend | Arabica, Robusta | Peru, Vietnam | 600m+ | — (unspecified, left blank) | — | Chocolate, Red Apple, Hazelnut, Green Tea |
| Cozy Blend | Blend | Arabica, Robusta | Brazil, Vietnam | 600m+ | — (unspecified, left blank) | — | Chocolate, Cherry, Vanilla, Apple |
| Gentle Brew Blend 4 | Blend | Arabica | Brazil, Peru | 800m+ | — (unspecified, left blank) | — | Chocolate, Red Apple, Hazelnut |

Process was deliberately left blank on all 4 blends — the source copy never states which process each blend component used, so it wasn't safe to guess. Region (`pa_region`) was also left blank on blends per the plan (skip for multi-origin products); it's set on all 6 single-origin products.

## 5. Rollout — done

Steps 1–4 below are complete (see Status section at top). Step 5 is optional and still open:

1. ✅ Fixed the Robusta Natural (id 13) description in wp-admin so region/process are correct.
2. ✅ Created the two subcategories under "Cà Phê"; assigned products (kept the parent category too — see 3a caveat).
3. ✅ Created the 5 global attributes and their terms; assigned per-product values from the table above.
4. ✅ Created/assigned flavor-note tags per product from each description's "Hương vị" line.
5. ⬜ Enable the "Filter Products by Attribute" block/widget on the shop page in wp-admin, if you want on-site faceted filtering immediately from WooCommerce's own theme rendering (independent of the Next.js site in section 6).

## 6. Frontend follow-up (separate from wp-admin work, only needed if the Next.js site should surface this)

Today `src/lib/products.ts` only reads `name/slug/price/weight/stock_status/images` from the WooCommerce API — variety/country/elevation/process aren't fetched or rendered at all; the site's "origin" chip is still hand-written per product in `CATALOG_COPY`. Doing the wp-admin work above is safe and won't change anything on the live site by itself. To actually replace `CATALOG_COPY` with live data and add filter UI for variety/country/elevation, `WcProduct`/`toBean()` in `products.ts` would need to also request `attributes`/`categories`/`tags` and map them onto `Bean` — a follow-up task, not required for the taxonomy itself.
