# EPIC content automation on n8n

> **Archived legacy jobs (2026-12-20):** `EPIC Content Generator (Tue 09:00)`
> (`9PINB9jyIt58j9Wo`) and `EPIC Auto Publisher (Thu 09:00)` (`vC843aMTrDah4cSn`)
> are **archived and retired**. Do not re-activate or import their JSON/REST
> writes: they used direct WordPress REST, had no Search Console gate, only
> published VI+EN, and had no durable publication receipts. Their IDs remain
> only for auditability. The replacement is the versioned, inactive v1
> workflow set documented under `seo/v1/` and in the final section below.

The legacy descriptions below are kept as historical migration context.

Instance: `https://n8n.onto.vn` (same server as `epic-n8n.n1.tinhgon.xyz`).
Workflow timezone is `Asia/Ho_Chi_Minh`.

| Workflow | ID | Trigger | Job |
|---|---|---|---|
| `EPIC Content Generator (Tue 09:00)` | `9PINB9jyIt58j9Wo` | cron `0 9 * * 2` | Pick one topic, write 7 locales, create 7 WordPress drafts |
| `EPIC Auto Publisher (Thu 09:00)` | `vC843aMTrDah4cSn` | cron `0 9 * * 4` | Preflight the set, publish VI + EN, verify, roll back on failure |

## Credentials used

| Name | Type | Notes |
|---|---|---|
| `EPIC WordPress (n8n automation)` | HTTP Basic Auth | WP user `epiccoffee` + the WordPress **Application Password** `epic-n8n-automation`. Revoke from wp-admin → Users → Profile → Application Passwords without touching the account password. |
| `DeepSeek API (ONTO)` | DeepSeek API | Reused from the ONTO KB Chat workflow. Create a separate EPIC key when one is available. |

`api.deepseek.com` is called through the LangChain `DeepSeek Chat Model` node, so
the raw key never appears in node parameters.

## State table

n8n Data Table `epic_content_runs` (id `LTwLHtSgBhVUVvp6`, project
`MBJV4eHCabJRY8d2`):

| Column | Meaning |
|---|---|
| `run_id` | `epic-YYYYMMDD-HHmm` |
| `run_date` | Local date, used by the rolling 7-day cap |
| `base_slug` | Master (VI) slug; locale siblings are `{base_slug}-en` … `-ja` |
| `pillar_id` / `category_id` | 0–5 and WordPress category 84–89 |
| `post_ids` | JSON array of `{locale, slug, id}` |
| `status` | `dry-run`, `drafted`, `published`, `partial`, `failed`, `void` |
| `created_at` / `published_at` | ISO timestamps |
| `notes` | Human-readable outcome |

`Pick Run` parses `created_at` with `Date.parse` — never compare these strings
lexicographically, because rows can be written in different UTC offsets.

## Generator pipeline

1. **Load Recent Runs** — reads every row of the state table.
2. **Check Cap** — counts rows with `run_date` inside the last 7 days and status
   `drafted`/`published`. Two is the cap; over the cap the run records `skipped`
   and stops.
3. **Fetch Existing Posts** — 100 newest posts in categories 84–89, for slug and
   title de-duplication.
4. **Select Topic** — DeepSeek picks one pillar + slug + angle, grounded only on
   the brand-facts block embedded in the `Check Cap` Code node.
5. **Parse Topic** — validates the slug, rejects duplicates, and expands into
   seven locale items (image id is chosen from the pillar pool by day-of-month).
6. **Generate Article** — one DeepSeek call per locale, batched 2 at a time.
7. **Build WP Payload** — validation gates (see below) and the REST payload.
8. **Create Draft** — `POST /wp-json/wp/v2/posts`, `status=draft`, 2 requests per
   batch.
9. **Save Run** — inserts the run row (`drafted` only when all 7 drafts exist).

`dryRun` is a constant in the `Check Cap` Code node. While it is `true` the
workflow generates and validates everything but creates no WordPress post.

## Publisher pipeline

1. **Load Drafted Runs** → **Pick Run** — newest `drafted` row created within
   72 hours with exactly 7 posts.
2. **Fetch Posts** — one request with `include=<ids>&status=any`.
3. **Preflight Set** — all-or-nothing gate: every post must still be a draft, in
   category 84–89, have a featured image, ≥800 characters of body, an inline
   `<img src="…">` with double quotes, and the expected locale slug.
4. **Publish Post** — publishes only `vi` and `en`. The other five locales stay
   as drafts for human review (policy Q1b).
5. **Wait For Cache** — 75 s, because the storefront caches WordPress reads for
   60 s.
6. **Fetch Public Page** — 3 retries, 25 s apart, non-fatal on failure.
7. **Finalize → All Public OK?** — on success the row becomes `published`; on any
   failure every published post is set back to `draft`, the row becomes `failed`.

## Validation gates (`Build WP Payload`)

| Gate | Rule |
|---|---|
| Slug | `^[a-z0-9]+(-[a-z0-9]+){1,12}$`, 8–95 chars, not already used |
| Script | `ru` Cyrillic, `hi` Devanagari, `zh` Han, `ko` Hangul, `ja` Kana/Han — title, excerpt and body |
| Title | 10–150 chars |
| Excerpt | ≥60 chars (≥40 for zh/ja/ko) |
| Body | ≥2,500 chars of HTML |
| Image | inline `<img src="…">` with **double** quotes (single quotes are invisible to `firstImageSrc()`) |
| Claims | rejects `chứng nhận`, `ISO`, `HACCP`, `Fair Trade`, customer counts, and any price/`đ`/`VND` amount |

## Operating

- **Run now:** `execute_workflow` over MCP, or *Execute workflow* in the editor.
  Both run the published version, so redeploy after editing.
- **Redeploy:** `PUT /api/v1/workflows/{id}` with `X-N8N-API-KEY`, then
  `publish_workflow` — an update alone does not change what executes.
- **Stop everything:** unpublish both workflows. No content is written.
- **Recover a stuck set:** set the row's `status` to `void` (or to `drafted` to
  retry) and re-run the publisher.

## Known limitations

- **No Search Console gate.** Topic choice is brand-facts + de-duplication only.
  Add a GSC credential and a topic-selection step before treating this as an SEO
  pipeline.
- **Slug-level de-duplication only** — two different slugs can still cover the
  same intent.
- **DeepSeek language drift** — the script gate catches wrong-script output but
  cannot judge translation quality. That is why only VI + EN auto-publish.
- **No notification channel.** Outcomes live in the state table and in the n8n
  execution list.
- The publisher does not consult WooCommerce, so an article can never quote a
  price — by design.

## Support chat and FAQ translation

- `epic-support-chat.workflow.json` — the storefront support webhook
  (`POST /webhook/epic-support-chat`, header `X-EPIC-Support-Key`). It accepts
  FAQ and product-advice payloads; the FAQ payload now optionally includes
  `faqBundle {version,count,bytes,truncated}` and an ordered `faqs[]`, and the
  prompt trims the least relevant FAQs before the oldest history turns.
- `epic-faq-translate.workflow.json` — `POST /webhook/epic-faq-translate`,
  header `X-EPIC-Faq-Key`. The WordPress `epic-support-faq` plugin sends the
  Vietnamese FAQ and receives `{translations:{en,ru,hi,zh,ko,ja}}`; the admin
  reviews the draft before publishing. Configure the URL and secret at
  wp-admin → Settings → EPIC Support FAQ.


## EPIC SEO v1 versioned workflows (2026-12-20) — inactive until staging

Owned contract: versioned, deterministic exports under `integrations/n8n/seo/v1/`:

| File | Trigger (Asia/Ho_Chi_Minh) | Purpose |
| --- | --- | --- |
| `seo/v1/epic-seo-tuesday.workflow.json` | Tue `0 9 * * 2` | Compare complete 28-day Search Console windows, paginate journal inventory across statuses and public storefront destinations, select an unused brief from the versioned source-backed catalogue (`seo/v1/briefs.json`), prefer refreshing an existing article whose brief matches, claim at most one evidence-backed new topic per rolling 7 days (2-set cap), freeze a source-backed brief, generate/evaluate Vietnamese separately, translate/adapt en/ru/hi/zh/ko/ja, validate all seven and save via Rust MCP only |
| `seo/v1/epic-seo-thursday.workflow.json` | Thu `0 9 * * 4`; Thu `15 9 * * 4`; Thu `30 10 * * 4`; daily `0 9 * * *` | Autopublish the exact eligible Tuesday seven-draft set within 72h (or reconcile), verify public HTML/canonical/content separately from sitemap at 09:15, recheck delayed propagation at +90 minutes, and report 28/56-day reviews separately from Google index (`index = unknown`, never inferred) |

- Both files are generated deterministically by
  `node integrations/n8n/seo/v1/generate-workflows.mjs` and have `active: false`,
  placeholder credential IDs (`CONFIGURE_*`), and `meta.legacyStatus: "archived"`.
  The Tuesday generator embeds the approved editorial catalogue from
  `seo/v1/briefs.json` into `Select source-backed brief`; each approved brief
  must carry public fact provenance URLs and explicitly approved photo assets,
  and `Prepare opportunity input` now reads `state` from
  `Check blockers & plan inventory`, `inventory` from `Accumulate inventory pages`,
  the combined GSC windows from `Prepare combined GSC input`, and the selected
  brief before `Evaluate Tuesday opportunity`. Code-node logic is tested offline
  by `src/lib/__tests__/seo-n8n-workflows.test.ts` (`npx vitest run`).
- **Journal writes/reads use only the authenticated WordPress Rust MCP adapter**
  (`https://admin.epicroastery.coffee/wp-json/mcp/mcp-adapter-default-server`,
  `mcp-adapter-execute-ability` → `epic-seo/*`). There is no direct
  `/wp-json/wp/v2/`, `/wc/v3/` or dashboard REST fallback. Search Console is
  read-only OAuth; public verification only reads storefront HTML/sitemap.
- Credentials are never stored in workflow JSON and the workflows never read
  `$env`: assign n8n credentials for the read-only Search Console account, the
  AI provider, and two separate n8n **Custom Auth** (`httpCustomAuth`)
  credentials for WordPress MCP. Each Custom Auth credential injects the HTTP
  Basic `Authorization` header for the Rust MCP adapter plus its scoped
  `X-Epic-Seo-Credential` header (`EPIC WordPress MCP + SEO Draft` for
  claim/freeze/save/validate, `EPIC WordPress MCP + SEO Publish` for
  publish/reconcile). The Rust MCP adapter maps that header into the
  `epic-seo/*` `credential` parameter when the body does not supply one, so the
  draft credential cannot publish and `N8N_BLOCK_ENV_ACCESS_IN_NODE` can stay
  enabled.
- Search Console API requests target the documented domain property
  `sc-domain:epicroastery.coffee` (`sites/sc-domain%3Aepicroastery.coffee/...`).
- **Activation gate:** import as new workflows with `active: false`; configure
  staging URL/credentials; run one manual dry/staging pass (paused/hold state,
  missing evidence, duplicate intent, incomplete 7 locales, edit-after-validation,
  interrupted publication reconciliation); only then enable schedules after
  explicit production approval. This repository change does not import, deploy
  or activate any live n8n workflow and performs no live content writes.
## EPIC SEO v1 daily production update (2026-12-21)

- Both v1 workflows now target the daily Vietnam schedule: draft at `07:00 Asia/Ho_Chi_Minh` (`0 7 * * *`) and publication at `09:00` (`0 9 * * *`), followed by verify `09:15`, propagation recheck `10:30`, and the daily 28/56-day review observer. Legacy `yqqK1U8yeEGxEnVh` must stay inactive.
- The old 7-day rolling/2-set cap and Tuesday/Thursday weekday checks were replaced by a same-day manifest rule and max one seven-locale publication per Vietnam calendar day (enforced in workflow selection and atomically in the Rust `epic-seo/publish` backend). Quality, source, seven-locale, concurrency/lease, rollback/reconciliation and no-eligible-work gates remain.
- Before saving drafts, `epic-seo/import-media` imports only approved source-backed external media with ONTO-style provenance/allowlist/robots/bytes/size/dedupe checks through authenticated WordPress Rust MCP; attribution is persisted and figures/captions/alt are rendered per locale, with fail-closed fallback to approved EPIC assets. See `seo/v1/README.md`.
