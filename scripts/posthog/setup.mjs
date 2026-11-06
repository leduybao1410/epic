#!/usr/bin/env node
/**
 * Creates the EPIC storefront's PostHog dashboard, insights and feature flag
 * through the PostHog REST API.
 *
 * Needs a Personal API key with `dashboard:write`, `insight:write` and
 * `feature_flag:write`. The key is read from POSTHOG_PERSONAL_API_KEY, then
 * from ~/.config/epic/posthog.env (never from the repo).
 *
 *   node scripts/posthog/setup.mjs
 *   node scripts/posthog/setup.mjs --host https://us.posthog.com --project 715536
 *   node scripts/posthog/setup.mjs --dry-run
 *
 * Idempotent: objects are matched by name/key and skipped when they exist, so
 * re-running after a failed partial run is safe.
 */

import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const argValue = (name) => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
};

function readConfigFile() {
  const path = argValue("--env-file") ?? join(homedir(), ".config/epic/posthog.env");
  try {
    const text = readFileSync(path, "utf8");
    const out = {};
    for (const line of text.split("\n")) {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (match) out[match[1]] = match[2].replace(/^["']|["']$/g, "");
    }
    return out;
  } catch {
    return {};
  }
}

const file = readConfigFile();
const key = process.env.POSTHOG_PERSONAL_API_KEY || file.POSTHOG_PERSONAL_API_KEY || "";
const host = (argValue("--host") || process.env.POSTHOG_HOST || file.POSTHOG_HOST || "https://us.posthog.com").replace(/\/$/, "");
const project = argValue("--project") || process.env.POSTHOG_PROJECT_ID || file.POSTHOG_PROJECT_ID || "";

if (!/^phx_[A-Za-z0-9]+$/.test(key)) {
  console.error("Missing or invalid POSTHOG_PERSONAL_API_KEY (expected phx_…).");
  process.exit(2);
}
if (!project) {
  console.error("Missing project id (--project or POSTHOG_PROJECT_ID).");
  process.exit(2);
}

const base = `${host}/api/projects/${project}`;

async function api(path, init = {}) {
  const response = await fetch(`${base}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  const text = await response.text();
  let body;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  if (!response.ok) {
    throw new Error(`${init.method ?? "GET"} ${path} → HTTP ${response.status}: ${String(text).slice(0, 300)}`);
  }
  return body;
}

/** Trend: one event, optional sum/p75 property and breakdown. */
function trend(name, description, event, options = {}) {
  return {
    name,
    description,
    query: {
      kind: "InsightVizNode",
      source: {
        kind: "TrendsQuery",
        series: [
          {
            kind: "EventsNode",
            event,
            name: options.seriesName ?? event,
            math: options.math ?? "dau",
            ...(options.mathProperty ? { math_property: options.mathProperty } : {}),
          },
        ],
        interval: options.interval ?? "day",
        dateRange: { date_from: options.dateFrom ?? "-30d", date_to: null },
        trendsFilter: { display: options.display ?? "ActionsLineGraph", showLegend: true },
        ...(options.breakdown
          ? {
              breakdownFilter: {
                breakdown: options.breakdown,
                breakdown_type: "event",
                breakdown_limit: options.breakdownLimit ?? 25,
              },
            }
          : {}),
      },
    },
  };
}

function funnel(name, description, steps, options = {}) {
  return {
    name,
    description,
    query: {
      kind: "InsightVizNode",
      source: {
        kind: "FunnelsQuery",
        series: steps.map((event) => ({ kind: "EventsNode", event, name: event })),
        dateRange: { date_from: options.dateFrom ?? "-30d", date_to: null },
        funnelsFilter: {
          funnelVizType: "steps",
          funnelOrderType: "ordered",
          layout: "vertical",
          breakdownAttributionType: "first_touch",
        },
        ...(options.breakdown
          ? {
              breakdownFilter: {
                breakdown: options.breakdown,
                breakdown_type: "event",
                breakdown_limit: 25,
              },
            }
          : {}),
      },
    },
  };
}

const DASHBOARD_NAME = "EPIC Storefront — Campaign & Purchase Health";

const INSIGHTS = [
  trend(
    "Promotion impressions",
    "view_promotion theo từng chiến dịch. Impression chỉ tính khi ≥50% khối hiển thị ≥1s, 1 lần/session.",
    "view_promotion",
    { breakdown: "promotion_id" },
  ),
  trend(
    "Promotion CTA clicks",
    "select_promotion theo từng chiến dịch. CTR = clicks / impressions.",
    "select_promotion",
    { breakdown: "promotion_id" },
  ),
  trend(
    "Promotion dismissals",
    "promotion_dismiss — mức khó chịu của popup; xem kèm median time_visible_ms.",
    "promotion_dismiss",
    { breakdown: "promotion_id" },
  ),
  funnel(
    "Promotion → purchase funnel",
    "Từ lúc thấy promotion đến khi mua. Nếu tỉ lệ ở bước select_promotion thấp, creative/vị trí là vấn đề.",
    ["view_promotion", "select_promotion", "add_to_cart", "begin_checkout", "purchase"],
    { breakdown: "promotion_id" },
  ),
  trend(
    "Web revenue (VND)",
    "Tổng value của purchase phía trình duyệt. Đối soát với WooCommerce, không dùng làm sổ doanh thu.",
    "purchase",
    { math: "sum", mathProperty: "value", seriesName: "Revenue", display: "ActionsLineGraph" },
  ),
  funnel(
    "Purchase funnel",
    "Phễu mua hàng tổng: xem sản phẩm → giỏ → checkout → mua.",
    ["view_item", "add_to_cart", "begin_checkout", "purchase"],
  ),
  trend(
    "Checkout errors",
    "checkout_error theo error_code — bước nào đang chặn khách.",
    "checkout_error",
    { math: "total", breakdown: "error_code", display: "ActionsBar" },
  ),
  trend(
    "Web vitals — LCP p75",
    "$web_vitals do posthog-js tự thu; p75 LCP theo ngày.",
    "$web_vitals",
    { math: "p75", mathProperty: "$web_vitals_LCP_value", seriesName: "LCP p75" },
  ),
];

const FLAG = {
  key: "popup-holdout",
  name: "Popup holdout (10%)",
  filters: {
    groups: [
      {
        properties: [],
        rollout_percentage: 10,
        variant: null,
      },
    ],
    multivariate: null,
    aggregation_group_type_index: null,
    payloads: {},
  },
  active: false,
  ensure_experience_continuity: false,
  description:
    "Chưa nối vào code. Bật khi triển khai holdout cho popup: nhóm 10% không thấy popup, dùng làm đối chứng để đo hiệu quả tăng thêm.",
};

async function main() {
  console.log(`PostHog ${host} · project ${project}${dryRun ? " · DRY RUN" : ""}`);

  const dashboards = await api("/dashboards/?limit=200");
  const existingDashboard = (dashboards.results ?? []).find((d) => d.name === DASHBOARD_NAME);
  let dashboardId = existingDashboard?.id;

  if (!dashboardId) {
    if (dryRun) {
      console.log(`would create dashboard: ${DASHBOARD_NAME}`);
    } else {
      const created = await api("/dashboards/", {
        method: "POST",
        body: JSON.stringify({
          name: DASHBOARD_NAME,
          description:
            "Đo hiệu quả chiến dịch (flash sale, Tháng Cà Phê) và sức khoẻ phễu mua hàng. Doanh thu chuẩn lấy từ WooCommerce; dashboard này để so sánh tương đối.",
          pinned: true,
        }),
      });
      dashboardId = created.id;
      console.log(`created dashboard ${dashboardId}`);
    }
  } else {
    console.log(`dashboard exists (${dashboardId})`);
  }

  const insights = await api("/insights/?limit=200");
  const existingNames = new Set((insights.results ?? []).map((i) => i.name));

  for (const insight of INSIGHTS) {
    if (existingNames.has(insight.name)) {
      console.log(`skip insight (exists): ${insight.name}`);
      continue;
    }
    if (dryRun) {
      console.log(`would create insight: ${insight.name}`);
      continue;
    }
    try {
      await api("/insights/", {
        method: "POST",
        body: JSON.stringify({
          name: insight.name,
          description: insight.description,
          query: insight.query,
          dashboards: dashboardId ? [dashboardId] : [],
        }),
      });
      console.log(`created insight: ${insight.name}`);
    } catch (error) {
      console.error(`failed insight "${insight.name}": ${error.message}`);
    }
  }

  const flags = await api("/feature_flags/?limit=200");
  const existingFlag = (flags.results ?? []).find((f) => f.key === FLAG.key);
  if (existingFlag) {
    console.log(`flag exists: ${FLAG.key}`);
  } else if (dryRun) {
    console.log(`would create flag: ${FLAG.key}`);
  } else {
    try {
      await api("/feature_flags/", { method: "POST", body: JSON.stringify(FLAG) });
      console.log(`created flag: ${FLAG.key} (inactive)`);
    } catch (error) {
      console.error(`failed flag "${FLAG.key}": ${error.message}`);
    }
  }

  if (dashboardId) {
    console.log(`\nDashboard: ${host}/project/${project}/dashboard/${dashboardId}`);
  }
  console.log("Data appears after the site deploys with NEXT_PUBLIC_POSTHOG_KEY set.");
}

await main();
