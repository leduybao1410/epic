import assert from "node:assert/strict";

const baseUrl = process.env.COFFEE_MONTH_E2E_URL ?? "http://127.0.0.1:3188";
const routes = [
  {
    path: "/vi/coffee",
    description: "Vietnamese coffee catalog",
    expected: "Chọn cà phê theo gu của bạn",
  },
  {
    path: "/vi/coffee/robusta-natural",
    description: "Vietnamese coffee product detail",
    expected: "Robusta Natural",
  },
  {
    path: "/vi/checkout",
    description: "Vietnamese checkout",
    expected: "Thanh toán",
  },
];

for (const route of routes) {
  const response = await fetch(new URL(route.path, baseUrl), { redirect: "manual" });
  const html = await response.text();
  assert.equal(response.status, 200, `${route.description} should return HTTP 200`);
  assert.ok(html.includes(route.expected), `${route.description} should render its expected content`);
  console.log(`PASS ${route.description}`);
}

// Keep these in sync with COFFEE_MONTH_STARTS_AT / COFFEE_MONTH_ENDS_AT in
// src/lib/coffee-month-campaign.ts (this .mjs can't import the TS module
// directly). The start was moved to 13:35 on 2026-10-06; the old 20:00 value
// made this check assert the banner was hidden while it was actually live.
const campaignStart = Date.parse("2026-10-06T13:35:00+07:00");
const campaignEnd = Date.parse("2026-11-01T00:00:00+07:00");
const campaignIsActive = Date.now() >= campaignStart && Date.now() < campaignEnd;
const catalog = await fetch(new URL("/vi/coffee", baseUrl));
const catalogHtml = await catalog.text();
assert.equal(
  catalogHtml.includes("Freeship mọi đơn toàn quốc"),
  campaignIsActive,
  "campaign banner should follow the Vietnam campaign window",
);
console.log(`PASS campaign banner ${campaignIsActive ? "visible" : "hidden outside window"}`);
