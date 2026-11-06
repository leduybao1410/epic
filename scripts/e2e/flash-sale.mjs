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

async function check(id, description, run) {
  try {
    const detail = await run();
    results.push({ id, description, ok: true, detail: detail ?? "" });
    console.log(`PASS ${id} ${description}${detail ? ` — ${detail}` : ""}`);
  } catch (error) {
    failures += 1;
    results.push({ id, description, ok: false, detail: error.message });
    console.log(`FAIL ${id} ${description} — ${error.message}`);
  }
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
//    promotion facts and an absolute product link.
for (const locale of LOCALES) {
  const { code, sample, cta } = locale;
  await check(
    `TC-B-${code}`,
    `Banner on /${code} (sample pack, CTA, price, absolute link)`,
    async () => {
      const { response, html } = await get(`/${code}`);
      assert.equal(response.status, 200, `HTTP ${response.status}`);
      assert.ok(html.includes("data-epic-flash-sale"), "banner missing");
      assert.ok(html.includes(sample), `missing "${sample}"`);
      assert.ok(html.includes(cta), `missing "${cta}"`);
      assert.ok(html.includes("15.000₫"), "missing sale price");
      assert.ok(html.includes("50.000₫"), "missing regular price");
      assert.ok(html.includes("−70%"), "missing discount badge");
      assert.ok(
        html.includes(`href="${ORIGIN}/${code}/coffee/${SLUG}"`),
        "CTA is not the absolute product URL",
      );
      return "ok";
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

// ── TC-P01..P03: product page carries the sample pack with both prices and
//    the remaining stock, and still opens on the 250g bag. Next.js serialises
//    the client payload with escaped quotes, hence the `\"` sequences.
await check("TC-P-01", "12g variation is on the product page with sale + regular price", async () => {
  const { html } = await get(`/vi/coffee/${SLUG}`);
  assert.ok(html.includes('variationId\\":880'), "12g variation missing");
  assert.ok(html.includes('price\\":\\"15.000₫'), "sale price missing in payload");
  assert.ok(html.includes('regularPrice\\":\\"50.000₫'), "struck-through price missing");
  return "ok";
});

await check("TC-P-02", "12g variation reports 10 packs left", async () => {
  const { html } = await get(`/vi/coffee/${SLUG}`);
  assert.ok(html.includes('stockLeft\\":10'), "stockLeft is not 10");
  return "ok";
});

await check("TC-P-03", "Product page still opens on the 250g bag", async () => {
  const { html } = await get(`/vi/coffee/${SLUG}`);
  const start = html.indexOf('id="product-purchase"');
  assert.ok(start > 0, "purchase panel missing");
  const panel = html.slice(start, start + 2500);
  assert.ok(panel.includes("350.000₫"), "250g price not rendered");
  assert.ok(panel.includes("250g"), "default pack is not 250g");
  assert.ok(!panel.includes("15.000₫"), "default pack is the 12g sample");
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
