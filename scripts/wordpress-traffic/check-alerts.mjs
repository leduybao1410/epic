import { readFile } from "node:fs/promises";

const groups = new Set(["products", "variations", "reviews", "orders", "wordpress_other", "all"]);
const reasons = new Set(["traffic_spike", "403", "429", "ECONNRESET"]);

async function checkAlerts() {
  const key = process.env.POSTHOG_TRAFFIC_QUERY_KEY;
  if (!key) throw new Error("missing_query_key");
  const sql = await readFile(new URL("./alerts.sql", import.meta.url), "utf8");
  const response = await fetch("https://us.posthog.com/api/projects/715536/query/", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query: { kind: "HogQLQuery", query: sql }, refresh: "force_blocking" }),
    signal: AbortSignal.timeout(25_000),
  });
  if (!response.ok) throw new Error(`http_${response.status}`);

  const { results } = await response.json();
  if (!Array.isArray(results)) throw new Error("missing_results");
  const minute = new Date(Math.floor(Date.now() / 60_000) * 60_000).toISOString();
  for (const [group, count, reason] of results) {
    if (!groups.has(group) || !reasons.has(reason) || !Number.isSafeInteger(count) || count < 1) {
      throw new Error("invalid_alert_result");
    }
    console.log(JSON.stringify({ event: "epic_wordpress_alert", minute, group, count, reason }));
  }
}

checkAlerts().catch((err) => {
  // Avoid serializing API responses or fetch errors with request details.
  const known = /^(missing_query_key|missing_results|invalid_alert_result|http_\d{3})$/;
  const reason = known.test(err.message) ? err.message : "query_failed";
  console.error(JSON.stringify({ event: "epic_wordpress_alert_check_failed", reason }));
  process.exitCode = 1;
});
