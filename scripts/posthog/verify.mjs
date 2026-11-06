#!/usr/bin/env node
/**
 * PostHog ingest check for the EPIC storefront.
 *
 * Sends one harmless probe event through the site's own `/ingest` proxy —
 * the same path the browser uses — so a green result proves four things at
 * once: the project token is valid, the proxy rewrite reaches PostHog, the
 * host is reachable from the deployment, and the event is accepted.
 *
 * Usage:
 *   node scripts/posthog/verify.mjs                       # localhost:3000
 *   node scripts/posthog/verify.mjs https://epicroastery.coffee
 *   node scripts/posthog/verify.mjs --direct              # skip the proxy
 *
 * The token is read from NEXT_PUBLIC_POSTHOG_KEY, then from .env.
 * Exit code 0 = accepted by PostHog.
 */

import { readFileSync } from "node:fs";

const DIRECT_HOST = "https://us.i.posthog.com";

function readKey() {
  if (process.env.NEXT_PUBLIC_POSTHOG_KEY) return process.env.NEXT_PUBLIC_POSTHOG_KEY;
  try {
    const env = readFileSync(new URL("../../.env", import.meta.url), "utf8");
    const match = env.match(/^\s*NEXT_PUBLIC_POSTHOG_KEY\s*=\s*(.+)\s*$/m);
    return match?.[1]?.trim().replace(/^["']|["']$/g, "") ?? "";
  } catch {
    return "";
  }
}

const args = process.argv.slice(2);
const direct = args.includes("--direct");
const baseUrl = args.find((arg) => !arg.startsWith("--")) ?? "http://localhost:3000";
const key = readKey();

if (!/^phc_[A-Za-z0-9]+$/.test(key)) {
  console.error("Missing or invalid NEXT_PUBLIC_POSTHOG_KEY (expected phc_…).");
  process.exit(2);
}

const endpoint = direct ? `${DIRECT_HOST}/capture/` : `${baseUrl.replace(/\/$/, "")}/ingest/capture/`;
const probeId = `epic-probe-${Date.now()}`;

const response = await fetch(endpoint, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    api_key: key,
    event: "epic_ingest_probe",
    properties: {
      distinct_id: probeId,
      source: direct ? "direct" : "site-proxy",
      $lib: "manual-verification",
    },
  }),
}).catch((error) => {
  console.error(`Could not reach ${endpoint}: ${error.message}`);
  process.exit(1);
});

const body = await response.text();
if (!response.ok) {
  console.error(`PostHog rejected the probe (HTTP ${response.status}): ${body.slice(0, 300)}`);
  process.exit(1);
}

console.log(`OK — probe accepted via ${endpoint}`);
console.log(`    distinct_id: ${probeId}`);
console.log("    Look for event `epic_ingest_probe` in PostHog → Activity → Live events.");
console.log("    (It is a synthetic event; do not use it in reports.)");
