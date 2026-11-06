/**
 * Flash-sale smoke test — the HTTP-checkable half of FLASH_SALE_TEST_CASES.md.
 *
 *   FLASH_SALE_E2E_URL=https://epicroastery.coffee node scripts/e2e/flash-sale.mjs
 *
 * Defaults to a local dev server (http://127.0.0.1:3100) like the other e2e
 * scripts. Every check is read-only: storefront pages plus the coupon-quote
 * preview endpoint, which re-resolves the cart exactly like checkout does but
 * never creates an order or moves money.
 */
import assert from "node:assert/strict";

const baseUrl = process.env.FLASH_SALE_E2E_URL ?? "http://127.0.0.1:3100";
const ORIGIN = "https://epicroastery.coffee";
const SLUG = "kenya-kiambu-kiratina";
const VARIATION_12G = 880;
const VARIATION_250G = 436;

let failures = 0;
const results = [];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The storefront talks to WooCommerce on every uncached render, and a smoke
 * run fires dozens of those in a few seconds. A 503 there is upstream load,
 * not a product bug, so retry it briefly instead of failing the case.
 */
function isUpstreamBlip(message) {
  return /503|catalog|ECONN|fetch failed|ETIMEDOUT/i.test(String(message));
}

async function check(id, description, run) {
  try {
    let detail;
    for (let attempt = 0; ; attempt += 1) {
      try {
        detail = await run();
        break;
      } catch (error) {
        if (attempt >= 2 || !isUpstreamBlip(error.message)) throw error;
        await sleep(3000);
      }
    }
    results.push({ id, description, ok: true, detail: detail ?? "" });
    console.log(`PASS ${id} ${description}${detail ? ` — ${detail}` : ""}`);
  } catch (error) {
    failures += 1;
    results.push({ id, description, ok: false, detail: error.message });
    console.log(`FAIL ${id} ${description} — ${error.message}`);
  }
  // Keep the run under WooCommerce's comfort zone.
  await sleep(700);
}

async function get(path) {
  const response = await fetch(new URL(path, baseUrl), { redirect: "manual" });
  return { response, html: await response.text() };
}

async function postJson(path, body) {
  const response = await fetch(new URL(path, baseUrl), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return { response, data: await response.json().catch(() => null) };
}

function cartLine(quantity, variationId = VARIATION_12G, grind = "whole") {
  return { slug: SLUG, variationId, quantity, grind, roasting: "phin" };
}

// ── Banner copy per locale: the two strings that prove the banner rendered
//    in that language (sample-pack label + CTA). Keep in sync with
//    src/locales/*.json -> flashSale.
const LOCALES = [
  { code: "vi", sample: "Túi mẫu 12g", cta: "Mua ngay" },
  { code: "en", sample: "Sample pack 12g", cta: "Shop now" },
  { code: "ru", sample: "Пробный пакет 12g", cta: "Купить" },
  { code: "hi", sample: "सैंपल पैक 12g", cta: "अभी खरीदें" },
  { code: "zh", sample: "样品装 12g", cta: "立即购买" },
  { code: "ko", sample: "샘플 팩 12g", cta: "바로 구매" },
  { code: "ja", sample: "サンプルパック 12g", cta: "今すぐ購入" },
];

console.log(`Flash-sale smoke test against ${baseUrl}\n`);

// ── TC-B01..B07: the banner is on the homepage in every locale, with the
//    promotion facts and an absolute product link. The homepage is served
//    from an ISR cache (s-maxage=60), so right after a deploy one locale can
//    still serve the previous render for a few seconds — retry before
//    calling it a failure, and report which cache state answered.
async function getHomepage(locale) {
  let last = { response: null, html: "", cache: "" };
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const response = await fetch(new URL(`/${locale}`, baseUrl), { redirect: "manual" });
    const html = await response.text();
    last = { response, html, cache: response.headers.get("x-nextjs-cache") ?? "" };
    if (html.includes("data-epic-flash-sale")) return last;
    if (attempt < 2) await sleep(5000);
  }
  return last;
}

for (const locale of LOCALES) {
  const { code, sample, cta } = locale;
  await check(
    `TC-B-${code}`,
    `Banner on /${code} (sample pack, CTA, price, absolute link)`,
    async () => {
      const { response, html, cache } = await getHomepage(code);
      assert.equal(response.status, 200, `HTTP ${response.status}`);
      assert.ok(html.includes("data-epic-flash-sale"), "banner missing");
      assert.ok(html.includes(sample), `missing "${sample}"`);
      assert.ok(html.includes(cta), `missing "${cta}"`);
      assert.ok(html.includes("15.000₫"), "missing sale price");
      assert.ok(html.includes("50.000₫"), "missing regular price");
      assert.ok(html.includes("−70%"), "missing discount badge");
      assert.ok(
        html.includes(`href="${ORIGIN}/${code}/coffee/${SLUG}?package-size=12g"`),
        "CTA is not the absolute product URL with the promoted pack",
      );
      return cache ? `cache ${cache}` : "ok";
    },
  );
}

// ── TC-Q01: no QR left in the banner or the page.
await check("TC-Q-01", "No QR asset referenced on the homepage", async () => {
  const { html } = await get("/vi");
  assert.ok(!html.includes("flash-sale/qr"), "QR markup still present");
  assert.ok(!html.includes("qrAlt"), "QR copy still present");
  return "ok";
});

await check("TC-Q-02", "Removed QR asset is gone (404)", async () => {
  const response = await fetch(new URL("/assets/flash-sale/qr-vi.svg", baseUrl));
  assert.equal(response.status, 404, `expected 404, got ${response.status}`);
  return "404";
});

// ── TC-F-01: the popup's "Shop now" must land on the promoted 12g sample,
//    not on the page's default 250g bag — it carries ?package-size=12g.
await check("TC-F-01", "Popup CTA links to the product with ?package-size=12g", async () => {
  const { html } = await getHomepage("vi");
  assert.ok(
    html.includes(`href="/vi/coffee/${SLUG}?package-size=12g"`),
    "popup CTA does not preselect the 12g sample",
  );
  return "ok";
});

// ── TC-P01..P03: product page carries the sample pack with both prices and
//    the remaining stock, and still opens on the 250g bag. Next.js serialises
//    the client payload with escaped quotes, hence the `\"` sequences.
await check("TC-P-01", "12g variation is on the product page with sale + regular price", async () => {
  const { response, html } = await get(`/vi/coffee/${SLUG}`);
  assert.equal(response.status, 200, `HTTP ${response.status}`);
  assert.ok(html.includes('variationId\\":880'), "12g variation missing");
  assert.ok(html.includes('price\\":\\"15.000₫'), "sale price missing in payload");
  assert.ok(html.includes('regularPrice\\":\\"50.000₫'), "struck-through price missing");
  return "ok";
});

await check("TC-P-02", "12g variation reports 10 packs left", async () => {
  const { response, html } = await get(`/vi/coffee/${SLUG}`);
  assert.equal(response.status, 200, `HTTP ${response.status}`);
  assert.ok(html.includes('stockLeft\\":10'), "stockLeft is not 10");
  return "ok";
});

await check("TC-P-03", "Product page still opens on the 250g bag", async () => {
  const { response, html } = await get(`/vi/coffee/${SLUG}`);
  assert.equal(response.status, 200, `HTTP ${response.status}`);
  const start = html.indexOf('id="product-purchase"');
  assert.ok(start > 0, "purchase panel missing");
  const panel = html.slice(start, start + 2500);
  assert.ok(panel.includes("350.000₫"), "250g price not rendered");
  assert.ok(panel.includes("250g"), "default pack is not 250g");
  assert.ok(!panel.includes("15.000₫"), "default pack is the 12g sample");
  return "default 250g · 350.000₫";
});

// ── TC-P-08: the `package-size` campaign parameter (what the popup CTA uses)
//    makes the page open straight on the sample pack, in the first paint.
await check("TC-P-08", "?package-size=12g opens the page on the 12g sample", async () => {
  const { response, html } = await get(`/vi/coffee/${SLUG}?package-size=12g`);
  assert.equal(response.status, 200, `HTTP ${response.status}`);
  const start = html.indexOf('id="product-purchase"');
  assert.ok(start > 0, "purchase panel missing");
  const panel = html.slice(start, start + 2500);
  assert.ok(panel.includes("15.000₫"), "12g price not rendered as the selected pack");
  assert.ok(panel.includes("50.000₫"), "struck-through 50.000₫ missing");
  return "preselected 12g · 15.000₫";
});

await check("TC-P-09", "An unknown package-size falls back to the 250g default", async () => {
  const { response, html } = await get(`/vi/coffee/${SLUG}?package-size=999g`);
  assert.equal(response.status, 200, `HTTP ${response.status}`);
  const start = html.indexOf('id="product-purchase"');
  assert.ok(start > 0, "purchase panel missing");
  const panel = html.slice(start, start + 2500);
  assert.ok(!panel.includes("15.000₫"), "unknown size should not select the 12g sample");
  assert.ok(panel.includes("350.000₫"), "default 250g price missing");
  return "default 250g · 350.000₫";
});

// ── TC-C01: the server-side ceiling. /api/coupon/quote resolves the cart the
//    same way /api/checkout does, before any order exists.
await check("TC-C-01", "10 sample packs price at 15.000₫ each (subtotal 150.000₫)", async () => {
  const { response, data } = await postJson("/api/coupon/quote", { items: [cartLine(10)] });
  assert.equal(response.status, 200, `HTTP ${response.status}: ${data?.error}`);
  assert.equal(data?.subtotal, 150000, `subtotal ${data?.subtotal}`);
  return "subtotal 150.000₫";
});

await check("TC-C-02", "11 packs in one line are rejected", async () => {
  const { response, data } = await postJson("/api/coupon/quote", { items: [cartLine(11)] });
  assert.equal(response.status, 400, `expected 400, got ${response.status}`);
  assert.match(String(data?.error), /only has 10 left/, `unexpected error: ${data?.error}`);
  return data.error;
});

await check("TC-C-03", "11 packs split across two grinds are rejected", async () => {
  const { response, data } = await postJson("/api/coupon/quote", {
    items: [cartLine(6, VARIATION_12G, "whole"), cartLine(5, VARIATION_12G, "phin")],
  });
  assert.equal(response.status, 400, `expected 400, got ${response.status}`);
  assert.match(String(data?.error), /only has 10 left/, `unexpected error: ${data?.error}`);
  return data.error;
});

await check("TC-C-04", "10 packs split across two grinds are accepted", async () => {
  const { response, data } = await postJson("/api/coupon/quote", {
    items: [cartLine(5, VARIATION_12G, "whole"), cartLine(5, VARIATION_12G, "phin")],
  });
  assert.equal(response.status, 200, `HTTP ${response.status}: ${data?.error}`);
  assert.equal(data?.subtotal, 150000, `subtotal ${data?.subtotal}`);
  return "subtotal 150.000₫";
});

// ── TC-R01: the promotion must not leak onto the other pack sizes.
await check("TC-R-01", "250g stays at its own price (350.000₫)", async () => {
  const { response, data } = await postJson("/api/coupon/quote", {
    items: [cartLine(1, VARIATION_250G)],
  });
  assert.equal(response.status, 200, `HTTP ${response.status}: ${data?.error}`);
  assert.equal(data?.subtotal, 350000, `subtotal ${data?.subtotal}`);
  return "subtotal 350.000₫";
});

console.log("");
if (failures > 0) {
  console.log(`${failures} of ${results.length} checks failed.`);
  process.exit(1);
}
console.log(`All ${results.length} checks passed.`);
