import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

type WorkflowNode = { name: string; type: string; parameters: Record<string, any>; credentials?: Record<string, any> };
type Workflow = {
  name: string;
  active: boolean;
  settings: Record<string, any>;
  meta: Record<string, any>;
  nodes: WorkflowNode[];
  connections: Record<string, { main: Array<Array<{ node: string }>> }>;
};

const readWorkflow = (file: string): Workflow =>
  JSON.parse(readFileSync(new URL(`../../../integrations/n8n/seo/v1/${file}`, import.meta.url), "utf8"));

const tuesday = readWorkflow("epic-seo-tuesday.workflow.json");
const thursday = readWorkflow("epic-seo-thursday.workflow.json");
const briefCatalog = JSON.parse(
  readFileSync(new URL("../../../integrations/n8n/seo/v1/briefs.json", import.meta.url), "utf8"),
);

function node(workflow: Workflow, name: string): WorkflowNode {
  const match = workflow.nodes.find((item) => item.name === name);
  if (!match) throw new Error(`missing node ${name}`);
  return match;
}

function runCode(
  workflow: Workflow,
  name: string,
  items: any[],
  context: { refs?: Record<string, any[]>; store?: Record<string, any>; env?: Record<string, string>; now?: Date; executionId?: string } = {},
) {
  const code = node(workflow, name).parameters.jsCode as string;
  const wrap = (item: any) => ({ json: item });
  const $input = {
    first: () => wrap(items[0]),
    last: () => wrap(items[items.length - 1]),
    all: () => items.map(wrap),
  };
  const $ = (ref: string) => {
    const list = context.refs?.[ref] ?? [];
    return {
      first: () => wrap(list[0]),
      last: () => wrap(list[list.length - 1]),
      all: () => list.map(wrap),
    };
  };
  const store = context.store ?? {};
  const fn = new Function(
    "$input",
    "$json",
    "$now",
    "$env",
    "$execution",
    "$getWorkflowStaticData",
    "$",
    code,
  );
  const result = fn(
    $input,
    items[0],
    context.now ?? new Date("2026-12-17T02:00:00Z"),
    context.env ?? {},
    { id: context.executionId ?? "test-exec-1" },
    () => store,
    $,
  ) as Array<{ json: any }>;
  return result.map((entry) => entry.json);
}

function mcpEnvelope(payload: unknown, isError = false) {
  return {
    jsonrpc: "2.0",
    id: 1,
    result: { isError, content: [{ type: "text", text: JSON.stringify(payload) }] },
  };
}

const baseState = {
  controls: { paused: false, hold: false, reason: "" },
  credentials: { draft_configured: true, publish_configured: true, separate: true },
  candidates: [],
  receipts: [],
  blockers: [],
};

const facts = [
  { id: "f1", text: "EPIC rang mẻ nhỏ hằng tuần.", source: "https://www.epicroastery.coffee/vi/roastery", asOf: "2026-12-15" },
  { id: "f2", text: "EPIC có nhiều dòng cà phê hạt.", source: "https://www.epicroastery.coffee/vi/coffee", asOf: "2026-12-15" },
];
const locales = ["vi", "en", "ru", "hi", "zh", "ko", "ja"] as const;
const ctaLabels: Record<string, string> = {
  vi: "Gửi yêu cầu rang B2B và nhận báo giá",
  en: "Request a B2B roasting quote",
  ru: "Запросить расчёт B2B-обжарки",
  hi: "B2B रोस्टिंग कोटेशन का अनुरोध करें",
  zh: "提交 B2B 烘焙报价请求",
  ko: "B2B 로스팅 견적 요청하기",
  ja: "B2B焙煎の見積もりを依頼する",
};
const brief = {
  keyword_primary: "bao quan ca phe",
  base_slug: "bao-quan-ca-phe",
  category: "roastery-update",
  facts,
  assets: [{ id: "a1", url: "/assets/hero-latte.jpg", approved: true }],
  cta_path_i18n: Object.fromEntries(locales.map((locale) => [locale, `/${locale}/wholesale`])),
  cta_label_i18n: ctaLabels,
  related_links: ["quan-ly-ca-phe", "kiem-soat-do-am"],
  market_context: { source: "USDA Foreign Agricultural Service, Vietnam: Coffee Annual (VM2026-0016), 20 May 2026" },
};

function completeWindow(start: string, end: string, rows: any[]) {
  return { start_date: start, end_date: end, rows };
}

function validContent(locale: string) {
  return `<p>${"EPIC Coffee Roaster roasts small batches weekly and stores coffee carefully for cafés. ".repeat(6)}</p>
<h2 id="criteria">5 criteria</h2><p>Check concrete criteria before choosing a roastery partner for your café.</p>
<ul><li>Criterion one with concrete steps</li><li>Criterion two with verification</li><li>Criterion three with freshness</li><li>Criterion four with transparent terms</li></ul>
<h2 id="steps">Step by step process</h2><p>Follow clear steps and prepare a useful brief.</p><ol><li>Define drinks and taste goals</li><li>Prepare a short brief</li><li>Run sample roasts</li><li>Cup and taste again after resting</li></ol>
<h2 id="market">Market context</h2><p>According to the USDA Foreign Agricultural Service Vietnam Coffee Annual (VM2026-0016, 20 May 2026), domestic coffee consumption continues to grow.</p>
<table><thead><tr><th>Stage</th><th>Goal</th></tr></thead><tbody><tr><td>Sample</td><td>Choose profile</td></tr><tr><td>Trial</td><td>Compare batch</td></tr><tr><td>Standing</td><td>Keep consistent</td></tr></tbody></table>
<h2 id="why">Why choose EPIC</h2><p>Read more in <a class="journey-link" href="/${locale}/news/quan-ly-ca-phe">managing café coffee</a> and <a class="journey-link" href="/${locale}/news/kiem-soat-do-am">moisture control</a>.</p>
<div class="wp-block-buttons"><div class="wp-block-button"><a class="wp-block-button__link" href="/${locale}/wholesale">${ctaLabels[locale]}</a></div></div>`;
}

function validDrafts() {
  const drafts: Record<string, any> = {};
  for (const locale of locales) {
    drafts[locale] = {
      title: `EPIC coffee guide ${locale}`,
      excerpt: `A useful excerpt about storing roasted coffee beans in ${locale}.`,
      content_html: validContent(locale),
      sourceIds: ["f1", "f2"],
      assetIds: ["a1"],
      slug: locale === "vi" ? "bao-quan-ca-phe" : `bao-quan-ca-phe-${locale}`,
    };
  }
  return drafts;
}

function validEvaluations(passed = true) {
  return Object.fromEntries(locales.map((locale) => [locale, {
    passed,
    score: 9,
    issues: [],
    checks: { facts: passed, reader_value: passed, structure: passed, cta: passed, claims_or_prices: !passed },
  }]));
}

describe("EPIC SEO v1 versioned n8n workflows", () => {
  it("ships inactive versioned workflows with Viet Nam schedules and MCP-only journal operations", () => {
    for (const workflow of [tuesday, thursday]) {
      expect(workflow.active).toBe(false);
      expect(workflow.settings.timezone).toBe("Asia/Ho_Chi_Minh");
      expect(workflow.meta.epicSeoVersion).toBe("v1");
      expect(workflow.meta.legacyStatus).toBe("archived");
      const raw = JSON.stringify(workflow);
      expect(raw).toContain("/wp-json/mcp/mcp-adapter-default-server");
      expect(raw).not.toContain("/wp-json/wp/v2/");
      expect(raw).not.toContain("/wc/v3/");
      expect(raw).not.toContain("/wp-json/epic-admin/v1/");
      expect(raw).not.toContain("$env");
      expect(raw).not.toMatch(/\bck_[a-z0-9_]{6,}/i);
      expect(raw).not.toMatch(/\bcs_[a-z0-9_]{6,}/i);
      expect(raw).not.toMatch(/application_password/i);
      for (const n of workflow.nodes) {
        if (n.type === "n8n-nodes-base.httpRequest") {
          for (const credential of Object.values(n.credentials ?? {})) {
            expect(String((credential as any).id)).toMatch(/^CONFIGURE_/);
          }
        }
        if (n.type === "n8n-nodes-base.code") {
          expect(() => new Function("$input", "$json", "$now", "$env", "$execution", "$getWorkflowStaticData", "$", n.parameters.jsCode)).not.toThrow();
        }
      }
    }
    const tuesdayCron = tuesday.nodes.filter((n) => n.type === "n8n-nodes-base.scheduleTrigger").map((n) => n.parameters.rule.interval[0].expression);
    expect(tuesdayCron).toEqual(["0 7 * * *"]);
    const thursdayCron = thursday.nodes.filter((n) => n.type === "n8n-nodes-base.scheduleTrigger").map((n) => n.parameters.rule.interval[0].expression);
    expect(thursdayCron).toEqual(["0 9 * * *", "15 9 * * *", "30 10 * * *", "0 9 * * *", "20 9 * * *"]);
    for (const wf of [tuesday, thursday]) {
      const names = new Set(wf.nodes.map((n) => n.name));
      const refs = new Set<string>();
      const scan = (value: any) => {
        if (typeof value === "string") {
          for (const match of value.matchAll(/\$\(\s*["']([^"']+)["']\s*\)/g)) refs.add(match[1]);
        } else if (value && typeof value === "object") {
          Object.values(value).forEach(scan);
        }
      };
      wf.nodes.forEach((n) => scan(n.parameters));
      for (const ref of refs) expect(names.has(ref), `missing node reference ${ref} in ${wf.name}`).toBe(true);
    }
    const rawTuesday = JSON.stringify(tuesday);
    expect(rawTuesday).toContain("wp-block-button__link");
    expect(rawTuesday).toContain("Góc nhìn thị trường");
    expect(rawTuesday).toContain("independent strict Vietnamese editorial judge");
    expect(rawTuesday).toContain("approved_related_slugs");
    for (const ability of ["get-state", "inventory-journal", "claim", "freeze-brief", "import-media", "save-draft", "validate-drafts"]) {
      expect(rawTuesday).toContain(`epic-seo/${ability}`);
    }
    const rawThursday = JSON.stringify(thursday);
    for (const ability of ["get-state", "publish", "reconcile-publication", "reread-journal"]) {
      expect(rawThursday).toContain(`epic-seo/${ability}`);
    }
    expect(tuesday.meta.legacyWorkflowId).toBe("9PINB9jyIt58j9Wo");
    expect(thursday.meta.legacyWorkflowId).toBe("vC843aMTrDah4cSn");

    const draftCredential = "CONFIGURE_EPIC_WORDPRESS_MCP_SEO_DRAFT_CREDENTIAL_IN_N8N";
    const publishCredential = "CONFIGURE_EPIC_WORDPRESS_MCP_SEO_PUBLISH_CREDENTIAL_IN_N8N";
    for (const name of ["Claim candidate", "Freeze source-backed brief", "Save locale draft", "Validate draft set"]) {
      const n = node(tuesday, name);
      expect(n.parameters.genericAuthType).toBe("httpCustomAuth");
      expect((n.credentials as any).httpCustomAuth.id).toBe(draftCredential);
    }
    for (const [wf, name] of [[tuesday, "Fetch journal inventory"], [thursday, "Publish exact seven-draft set"], [thursday, "Reconcile publication receipt"]]) {
      const n = node(wf as Workflow, name as string);
      expect(n.parameters.genericAuthType).toBe("httpCustomAuth");
    }
    expect((node(thursday, "Publish exact seven-draft set").credentials as any).httpCustomAuth.id).toBe(publishCredential);
    expect((node(thursday, "Reconcile publication receipt").credentials as any).httpCustomAuth.id).toBe(publishCredential);
    expect((node(tuesday, "Fetch journal inventory").credentials as any).httpCustomAuth.id).toBe(draftCredential);
    expect(publishCredential).not.toBe(draftCredential);
    for (const name of ["Fetch Search Console previous 28 days", "Fetch Search Console current 28 days"]) {
      const n = node(tuesday, name);
      expect(n.parameters.url).toBe("https://www.googleapis.com/webmasters/v3/sites/sc-domain%3Aepicroastery.coffee/searchAnalytics/query");
    }
  });

  it("blocks Tuesday work on pause/hold, missing credentials or unreadable MCP envelopes", () => {
    const paused = runCode(tuesday, "Check blockers & plan inventory", [mcpEnvelope({ ...baseState, controls: { paused: true, reason: "Kiểm tra" } })])[0];
    expect(paused).toMatchObject({ blocked: true, code: "pipeline_paused" });
    const held = runCode(tuesday, "Check blockers & plan inventory", [mcpEnvelope({ ...baseState, controls: { paused: false, hold: true, reason: "Chờ" } })])[0];
    expect(held).toMatchObject({ blocked: true, code: "pipeline_held" });
    const missingKey = runCode(tuesday, "Check blockers & plan inventory", [mcpEnvelope({ ...baseState, credentials: { draft_configured: false, publish_configured: true, separate: true } })])[0];
    expect(missingKey).toMatchObject({ blocked: true, code: "seo_draft_credential_unconfigured" });
    const badEnvelope = runCode(tuesday, "Check blockers & plan inventory", [{ result: { content: [] } }])[0];
    expect(badEnvelope).toMatchObject({ blocked: true, code: "invalid_mcp_envelope" });
    const ready = runCode(tuesday, "Check blockers & plan inventory", [mcpEnvelope(baseState)])[0];
    expect(ready.blocked).toBe(false);
    expect(ready.page).toBe(1);
    expect(ready.statuses).toContain("publish");
  });

  it("paginates and deduplicates journal inventory across statuses", () => {
    const store: Record<string, any> = {};
    const page1 = runCode(tuesday, "Accumulate inventory pages", [{
      page: 1,
      response: mcpEnvelope({
        page: 1, per_page: 2, total: 3, has_more: true, statuses: ["publish", "draft"],
        items: [
          { post_id: 10, base_slug: "a", locale: "vi", status: "publish", intent_key: "a", destination_url: "https://www.epicroastery.coffee/vi/news/a" },
          { post_id: 11, base_slug: "a", locale: "en", status: "draft", intent_key: "a", destination_url: "https://www.epicroastery.coffee/en/news/a" },
        ],
      }),
    }], { store });
    expect(page1[0].hasMore).toBe(true);
    expect(page1[0].inventory.items).toHaveLength(2);
    const page2 = runCode(tuesday, "Accumulate inventory pages", [{
      page: 2,
      response: mcpEnvelope({
        page: 2, per_page: 2, total: 3, has_more: false, statuses: ["publish", "draft"],
        items: [
          { post_id: 11, base_slug: "a", locale: "en", status: "draft", intent_key: "a", destination_url: "https://www.epicroastery.coffee/en/news/a" },
          { post_id: 12, base_slug: "b", locale: "vi", status: "pending", intent_key: "b", destination_url: "https://www.epicroastery.coffee/vi/news/b" },
        ],
      }),
    }], { store });
    expect(page2[0].hasMore).toBe(false);
    expect(page2[0].inventory.items.map((item: any) => item.post_id)).toEqual([10, 11, 12]);
  });

  it("evaluates complete 28-day Search Console windows and prefers refresh before one new topic", () => {
    const baseInput = {
      state: baseState,
      inventory: { items: [] },
      gsc: {
        current: completeWindow("2026-11-20", "2026-12-17", []),
        previous: completeWindow("2026-10-23", "2026-11-19", []),
      },
      now: "2026-12-17T02:00:00Z",
      brief,
    };
    const incomplete = runCode(tuesday, "Evaluate daily opportunity", [{
      ...baseInput,
      gsc: {
        current: completeWindow("2026-11-21", "2026-12-18", []),
        previous: completeWindow("2026-10-23", "2026-11-19", []),
      },
    }])[0];
    expect(incomplete).toMatchObject({ selected: false, code: "incomplete_search_console_windows" });
    const futureWindow = runCode(tuesday, "Evaluate daily opportunity", [{
      ...baseInput,
      gsc: {
        current: completeWindow("2026-12-02", "2026-12-29", []),
        previous: completeWindow("2026-11-04", "2026-12-01", []),
      },
    }])[0];
    expect(futureWindow.code).toBe("incomplete_search_console_windows");
    const gapWindow = runCode(tuesday, "Evaluate daily opportunity", [{
      ...baseInput,
      gsc: {
        current: completeWindow("2026-11-21", "2026-12-18", []),
        previous: completeWindow("2026-10-22", "2026-11-18", []),
      },
    }])[0];
    expect(gapWindow.code).toBe("incomplete_search_console_windows");

    const missingEvidence = runCode(tuesday, "Evaluate daily opportunity", [{ ...baseInput, brief: { ...brief, facts: [] } }])[0];
    expect(missingEvidence).toMatchObject({ selected: false, code: "missing_evidence" });
    const unapprovedAsset = runCode(tuesday, "Evaluate daily opportunity", [{ ...baseInput, brief: { ...brief, assets: [{ id: "a1", url: "/x.jpg", approved: false }] } }])[0];
    expect(unapprovedAsset).toMatchObject({ selected: false, code: "unapproved_asset" });
    const duplicateIntent = runCode(tuesday, "Evaluate daily opportunity", [{
      ...baseInput,
      inventory: { items: [{ status: "publish", base_slug: "bao-quan-ca-phe", intent_key: "bao-quan-ca-phe", destination_url: "https://www.epicroastery.coffee/vi/news/bao-quan-ca-phe" }] },
    }])[0];
    expect(duplicateIntent).toMatchObject({ selected: false, code: "duplicate_intent" });
    // Old rolling 7-day/2-set cap no longer blocks daily publishing.
    const priorDays = runCode(tuesday, "Evaluate daily opportunity", [{
      ...baseInput,
      state: {
        ...baseState,
        candidates: [
          { id: "c1", status: "drafted", createdAt: "2026-12-15T02:00:00Z", base_slug: "other-1", intent_key: "other-1" },
          { id: "c2", status: "validated", createdAt: "2026-12-16T02:00:00Z", base_slug: "other-2", intent_key: "other-2" },
        ],
      },
    }])[0];
    expect(priorDays).toMatchObject({ selected: true, action: "create", manifest_date: "2026-12-17" });
    const sameDay = runCode(tuesday, "Evaluate daily opportunity", [{
      ...baseInput,
      state: {
        ...baseState,
        candidates: [
          { id: "c-today", status: "validated", manifest_date: "2026-12-17", createdAt: "2026-12-17T00:30:00Z", base_slug: "other-today", intent_key: "other-today" },
        ],
      },
    }])[0];
    expect(sameDay).toMatchObject({ selected: false, code: "daily_draft_limit" });
    // A failed pre-draft run (claim/freeze only) may retry the same candidate on the same day.
    const retryable = runCode(tuesday, "Evaluate daily opportunity", [{
      ...baseInput,
      state: {
        ...baseState,
        candidates: [
          { id: "c-retry", status: "brief_frozen", manifest_date: "2026-12-17", createdAt: "2026-12-17T00:30:00Z", base_slug: "bao-quan-ca-phe", intent_key: "bao-quan-ca-phe" },
        ],
      },
    }])[0];
    expect(retryable).toMatchObject({ selected: true, action: "create", manifest_date: "2026-12-17" });

    const refresh = runCode(tuesday, "Evaluate daily opportunity", [{
      ...baseInput,
      inventory: { items: [{ status: "publish", base_slug: "old-guide", locale: "vi", intent_key: "old-guide", destination_url: "https://www.epicroastery.coffee/vi/news/old-guide" }] },
      gsc: {
        current: completeWindow("2026-11-20", "2026-12-17", [{ keys: ["https://www.epicroastery.coffee/vi/news/old-guide"], clicks: 2, impressions: 50, position: 14 }]),
        previous: completeWindow("2026-10-23", "2026-11-19", [{ keys: ["https://www.epicroastery.coffee/vi/news/old-guide"], clicks: 8, impressions: 70, position: 9 }]),
      },
      brief: { ...brief, keyword_primary: "old guide", base_slug: "old-guide" },
    }])[0];
    expect(refresh).toMatchObject({ selected: true, action: "refresh", base_slug: "old-guide" });
    expect(refresh.target.destination_url).toBe("https://www.epicroastery.coffee/vi/news/old-guide");

    const create = runCode(tuesday, "Evaluate daily opportunity", [{
      ...baseInput,
      gsc: {
        current: completeWindow("2026-11-20", "2026-12-17", [{ keys: ["https://www.epicroastery.coffee/vi/news/unrelated"], clicks: 1, impressions: 10, position: 20 }]),
        previous: completeWindow("2026-10-23", "2026-11-19", [{ keys: ["https://www.epicroastery.coffee/vi/news/unrelated"], clicks: 1, impressions: 10, position: 20 }]),
      },
    }])[0];
    expect(create).toMatchObject({ selected: true, action: "create", base_slug: "bao-quan-ca-phe", intent_key: "bao-quan-ca-phe" });
    expect(create.evidence).toHaveLength(2);
  });

  it("sources Tuesday briefs from the versioned approved catalogue and wires state/inventory/GSC into evaluation", () => {
    const briefCatalog = JSON.parse(
      readFileSync(new URL("../../../integrations/n8n/seo/v1/briefs.json", import.meta.url), "utf8"),
    );
    expect(briefCatalog.briefs.length).toBeGreaterThan(0);
    for (const item of briefCatalog.briefs) {
      expect(item.facts.length).toBeGreaterThan(0);
      for (const fact of item.facts) {
        expect(fact.id).toBeTruthy();
        expect(fact.text.length).toBeGreaterThan(10);
        expect(fact.source).toMatch(/^https:\/\/www\.epicroastery\.coffee\//);
      }
      for (const asset of item.assets ?? []) {
        expect(asset.approved).toBe(true);
        expect(asset.url).toMatch(/^\/assets\/.+/);
      }
      for (const locale of locales) {
        const path = item.cta_path_i18n?.[locale];
        expect([`/${locale}/wholesale`, `/${locale}/promotion/thue-may-pha-che-tu-dong-2027`]).toContain(path);
        expect(String(item.cta_label_i18n?.[locale] || "").length).toBeGreaterThan(5);
      }
      expect(Array.isArray(item.related_links)).toBe(true);
      expect(item.related_links.length).toBeGreaterThanOrEqual(2);
      expect(item.market_context?.source).toContain("USDA");
    }

    expect(Array.isArray(briefCatalog.campaigns)).toBe(true);
    const campaign = briefCatalog.campaigns.find((item: any) => item.id === "jan-2027-machine-rental");
    expect(campaign).toMatchObject({
      starts_on: "2026-12-21",
      valid_until: "2027-01-31",
      weekly_target_min: 2,
      weekly_target_max: 3,
      reserved_weekdays: [1, 3, 6],
    });
    const campaignBriefs = briefCatalog.briefs.filter((item: any) => item.campaign_id === "jan-2027-machine-rental");
    expect(campaignBriefs.length).toBeGreaterThanOrEqual(12);
    expect(new Set(campaignBriefs.map((item: any) => item.base_slug)).size).toBe(campaignBriefs.length);
    expect(new Set(campaignBriefs.map((item: any) => item.keyword_primary)).size).toBe(campaignBriefs.length);
    for (const item of campaignBriefs) {
      expect(item.valid_until).toBe("2027-01-31");
      expect(item.assets.every((asset: any) => asset.approved === true && asset.url.startsWith("/assets/"))).toBe(true);
      for (const locale of locales) {
        expect(item.cta_path_i18n[locale]).toBe(`/${locale}/promotion/thue-may-pha-che-tu-dong-2027`);
        expect(String(item.cta_label_i18n[locale] || "").trim().length).toBeGreaterThan(4);
      }
    }

    const stateItem = { json: { blocked: false, state: baseState } };
    const inventoryItem = { json: { inventory: { items: [] } } };
    const combinedGsc = { json: { gsc: { current: completeWindow("2026-11-20", "2026-12-17", []), previous: completeWindow("2026-10-23", "2026-11-19", []) } } };

    const selectedBrief = runCode(tuesday, "Select source-backed brief", [combinedGsc.json], {
      refs: {
        "Check blockers & plan inventory": [stateItem.json],
        "Accumulate inventory pages": [inventoryItem.json],
      },
    })[0];
    expect(selectedBrief.brief.base_slug).toBe(briefCatalog.briefs[0].base_slug);
    expect(selectedBrief.source).toBe("versioned_approved_brief_catalog");
    expect(selectedBrief.catalog_version).toBe(briefCatalog.version);
    expect(selectedBrief.brief.facts[0].source).toMatch(/^https:\/\//);

    const prepared = runCode(tuesday, "Prepare opportunity input", [selectedBrief], {
      refs: {
        "Check blockers & plan inventory": [stateItem.json],
        "Accumulate inventory pages": [inventoryItem.json],
        "Select source-backed brief": [selectedBrief],
      },
      now: new Date("2026-12-17T02:00:00Z"),
    })[0];
    expect(prepared.state).toEqual(baseState);
    expect(prepared.inventory.items).toEqual([]);
    expect(prepared.brief.base_slug).toBe(selectedBrief.brief.base_slug);
    expect(prepared.now).toBe("2026-12-17T02:00:00.000Z");
    expect(prepared.gsc.current.start_date).toBe("2026-11-20");

    const evaluated = runCode(tuesday, "Evaluate daily opportunity", [prepared])[0];
    expect(evaluated).toMatchObject({
      selected: true,
      action: "create",
      base_slug: briefCatalog.briefs[0].base_slug,
    });

    const retryBrief = runCode(tuesday, "Select source-backed brief", [combinedGsc.json], {
      refs: {
        "Check blockers & plan inventory": [{ json: { blocked: false, state: { ...baseState, candidates: [{ id: "c-retry", status: "brief_frozen", base_slug: briefCatalog.briefs[0].base_slug, intent_key: briefCatalog.briefs[0].keyword_primary }] } } }],
        "Accumulate inventory pages": [inventoryItem.json],
      },
    })[0];
    expect(retryBrief.brief.base_slug).toBe(briefCatalog.briefs[0].base_slug);
    const usedInventory = {
      json: {
        inventory: {
          items: [{ status: "publish", base_slug: briefCatalog.briefs[0].base_slug, intent_key: briefCatalog.briefs[0].keyword_primary }],
        },
      },
    };
    const nextBrief = runCode(tuesday, "Select source-backed brief", [combinedGsc.json], {
      refs: {
        "Check blockers & plan inventory": [stateItem.json],
        "Accumulate inventory pages": [usedInventory.json],
      },
    })[0];
    expect(nextBrief.brief.base_slug).toBe(briefCatalog.briefs[1].base_slug);

    const exhausted = {
      json: {
        inventory: {
          items: briefCatalog.briefs.map((item: any) => ({
            status: "publish",
            base_slug: item.base_slug,
            intent_key: item.keyword_primary,
          })),
        },
      },
    };
    const noBrief = runCode(tuesday, "Select source-backed brief", [combinedGsc.json], {
      refs: {
        "Check blockers & plan inventory": [stateItem.json],
        "Accumulate inventory pages": [exhausted.json],
      },
    })[0];
    expect(noBrief).toMatchObject({ brief: null, code: "no_unused_approved_brief" });

    const noBriefPrepared = runCode(tuesday, "Prepare opportunity input", [noBrief], {
      refs: {
        "Check blockers & plan inventory": [stateItem.json],
        "Accumulate inventory pages": [inventoryItem.json],
        "Select source-backed brief": [noBrief],
      },
      now: new Date("2026-12-17T02:00:00Z"),
    })[0];
    expect(runCode(tuesday, "Evaluate daily opportunity", [noBriefPrepared])[0]).toMatchObject({
      selected: false,
      code: "no_unused_approved_brief",
    });

    const unmatchedDrop = runCode(tuesday, "Evaluate daily opportunity", [{
      ...prepared,
      inventory: { items: [{ status: "publish", base_slug: "old-guide", locale: "vi", intent_key: "old-guide", destination_url: "https://www.epicroastery.coffee/vi/news/old-guide" }] },
      gsc: {
        current: completeWindow("2026-11-20", "2026-12-17", [{ keys: ["https://www.epicroastery.coffee/vi/news/old-guide"], clicks: 2, impressions: 50, position: 14 }]),
        previous: completeWindow("2026-10-23", "2026-11-19", [{ keys: ["https://www.epicroastery.coffee/vi/news/old-guide"], clicks: 8, impressions: 70, position: 9 }]),
      },
    }])[0];
    expect(unmatchedDrop).toMatchObject({
      selected: true,
      action: "create",
      base_slug: briefCatalog.briefs[0].base_slug,
    });
  });

  it("requires exactly seven complete, source-grounded locale drafts and one correction pass", () => {
    const input = { brief, base_slug: "bao-quan-ca-phe", drafts: validDrafts(), evaluations: validEvaluations(), correctionPass: 0 };
    const ok = runCode(tuesday, "Validate seven-locale drafts", [input])[0];
    expect(ok).toMatchObject({ ok: true, locale_count: 7 });
    expect(ok.drafts.map((d: any) => d.locale)).toEqual(["vi", "en", "ru", "hi", "zh", "ko", "ja"]);
    expect(ok.drafts[1].slug).toBe("bao-quan-ca-phe-en");

    const missing = validDrafts();
    delete missing.ja;
    const missingResult = runCode(tuesday, "Validate seven-locale drafts", [{ ...input, drafts: missing }])[0];
    expect(missingResult.code).toBe("incomplete_locales");
    expect(missingResult.errors.some((e: any) => e.code === "incomplete_locales")).toBe(true);

    const draftsWithBadSource = validDrafts();
    draftsWithBadSource.en.sourceIds = ["f1", "f9"];
    const sourceResult = runCode(tuesday, "Validate seven-locale drafts", [{ ...input, drafts: draftsWithBadSource }])[0];
    expect(sourceResult.errors.some((e: any) => e.code === "source_contract_invalid")).toBe(true);

    const draftsNoSources = validDrafts();
    draftsNoSources.vi.sourceIds = [];
    expect(runCode(tuesday, "Validate seven-locale drafts", [{ ...input, drafts: draftsNoSources }])[0].errors.some((e: any) => e.code === "source_contract_invalid")).toBe(true);

    const draftsWithBadAsset = validDrafts();
    draftsWithBadAsset.ru.assetIds = ["not-approved"];
    expect(runCode(tuesday, "Validate seven-locale drafts", [{ ...input, drafts: draftsWithBadAsset }])[0].errors.some((e: any) => e.code === "unapproved_asset")).toBe(true);

    const draftsWrongSlug = validDrafts();
    draftsWrongSlug.ko.slug = "wrong-slug";
    expect(runCode(tuesday, "Validate seven-locale drafts", [{ ...input, drafts: draftsWrongSlug }])[0].errors.some((e: any) => e.code === "slug_contract_mismatch")).toBe(true);

    const failedEval = runCode(tuesday, "Validate seven-locale drafts", [{ ...input, evaluations: validEvaluations(false), correctionPass: 0 }])[0];
    expect(failedEval.errors.some((e: any) => e.code === "quality_correction_required")).toBe(true);
    const corrected = runCode(tuesday, "Validate seven-locale drafts", [{ ...input, evaluations: validEvaluations(false), correctionPass: 1 }])[0];
    expect(corrected.errors.some((e: any) => e.code === "correction_limit_exceeded")).toBe(true);
    const missingEval = validEvaluations();
    delete (missingEval as any).hi;
    expect(runCode(tuesday, "Validate seven-locale drafts", [{ ...input, evaluations: missingEval }])[0].errors.some((e: any) => e.code === "evaluation_missing")).toBe(true);
    const draftsWithImage = validDrafts();
    draftsWithImage.vi.content_html = '<p><img src="https://example.com/arbitrary.jpg" alt="x"></p>' + draftsWithImage.vi.content_html;
    expect(runCode(tuesday, "Validate seven-locale drafts", [{ ...input, drafts: draftsWithImage }])[0].errors.some((e: any) => e.code === "arbitrary_media_markup")).toBe(true);
    const draftsNoAsset = validDrafts();
    draftsNoAsset.vi.assetIds = [];
    expect(runCode(tuesday, "Validate seven-locale drafts", [{ ...input, drafts: draftsNoAsset }])[0].errors.some((e: any) => e.code === "missing_approved_asset")).toBe(true);
    const draftsNoCta = validDrafts();
    draftsNoCta.vi.content_html = draftsNoCta.vi.content_html.replace(/<div class="wp-block-buttons">.*?<\/div><\/div>/, "");
    expect(runCode(tuesday, "Validate seven-locale drafts", [{ ...input, drafts: draftsNoCta }])[0].errors.some((e: any) => e.code === "missing_cta")).toBe(true);
    const draftsWrongCtaUrl = validDrafts();
    draftsWrongCtaUrl.vi.content_html = draftsWrongCtaUrl.vi.content_html.replace('href="/vi/wholesale"', 'href="/vi/coffee"');
    expect(runCode(tuesday, "Validate seven-locale drafts", [{ ...input, drafts: draftsWrongCtaUrl }])[0].errors.some((e: any) => e.code === "invalid_cta_url")).toBe(true);
    const draftsWrongCtaLabel = validDrafts();
    draftsWrongCtaLabel.en.content_html = draftsWrongCtaLabel.en.content_html.replace(ctaLabels.en, "Click here");
    expect(runCode(tuesday, "Validate seven-locale drafts", [{ ...input, drafts: draftsWrongCtaLabel }])[0].errors.some((e: any) => e.code === "invalid_cta_label")).toBe(true);
    const draftsWrongLocaleLink = validDrafts();
    draftsWrongLocaleLink.en.content_html = draftsWrongLocaleLink.en.content_html.replace('href="/en/news/quan-ly-ca-phe"', 'href="/vi/news/quan-ly-ca-phe"');
    expect(runCode(tuesday, "Validate seven-locale drafts", [{ ...input, drafts: draftsWrongLocaleLink }])[0].errors.some((e: any) => e.code === "locale_link_mismatch")).toBe(true);
    const draftsMissingLinks = validDrafts();
    draftsMissingLinks.vi.content_html = draftsMissingLinks.vi.content_html.replace(/<a class="journey-link"[^>]*>.*?<\/a>/g, "");
    expect(runCode(tuesday, "Validate seven-locale drafts", [{ ...input, drafts: draftsMissingLinks }])[0].errors.some((e: any) => e.code === "missing_contextual_links")).toBe(true);
    const draftsShallow = validDrafts();
    draftsShallow.vi.content_html = `<p>${"Nội dung mỏng chỉ tóm tắt chung chung về EPIC. ".repeat(10)}</p><h2>Tóm tắt</h2><p>Không có bước đi cụ thể.</p>`;
    expect(runCode(tuesday, "Validate seven-locale drafts", [{ ...input, drafts: draftsShallow }])[0].errors.some((e: any) => e.code === "shallow_structure")).toBe(true);
    const judgeMissingChecks = validEvaluations();
    delete (judgeMissingChecks.en as any).checks;
    expect(runCode(tuesday, "Validate seven-locale drafts", [{ ...input, evaluations: judgeMissingChecks }])[0].errors.some((e: any) => e.code === "judge_checks_failed")).toBe(true);
  });

  it("selects the same-day validated manifest once per Vietnam calendar day and holds incomplete or edited sets", () => {
    const locales = ["vi", "en", "ru", "hi", "zh", "ko", "ja"].map((locale) => ({
      locale, validated: true, status: "validated", content_hash: "a".repeat(64), slug: locale === "vi" ? "bao-quan-ca-phe" : `bao-quan-ca-phe-${locale}`,
    }));
    const candidate = {
      id: "cand-day", base_slug: "bao-quan-ca-phe", baseSlug: "bao-quan-ca-phe", intent_key: "bao-quan", status: "validated",
      brief_hash: "b".repeat(64), briefHash: "b".repeat(64), manifest_date: "2026-12-17", created_at: "2026-12-17T00:30:00Z", action: "create", locales,
    };
    const state = { ...baseState, candidates: [candidate], receipts: [] };
    const now = "2026-12-17T02:00:00Z";
    const selected = runCode(thursday, "Select eligible same-day manifest", [{ state, now }])[0];
    expect(selected).toMatchObject({ selected: true, publication_key: "seo-bao-quan-ca-phe-20261217", manifest_date: "2026-12-17" });
    expect(selected.publish_parameters.expected_brief_hash).toBe("b".repeat(64));
    expect(selected.publish_parameters.idempotency_key).toBe("seo-claim-bao-quan-ca-phe-2026-12-17");

    const paused = runCode(thursday, "Select eligible same-day manifest", [{ state: { ...state, controls: { paused: true } }, now }])[0];
    expect(paused.code).toBe("pipeline_paused");
    const held = runCode(thursday, "Select eligible same-day manifest", [{ state: { ...state, controls: { hold: true, reason: "x" } }, now }])[0];
    expect(held.code).toBe("pipeline_held");
    const missingPublishKey = runCode(thursday, "Select eligible same-day manifest", [{ state: { ...state, credentials: { publish_configured: false } }, now }])[0];
    expect(missingPublishKey.code).toBe("seo_publish_credential_unconfigured");
    const uncertainReceipt = runCode(thursday, "Select eligible same-day manifest", [{ state: { ...state, receipts: [{ status: "uncertain", candidate_id: "cand-day" }] }, now }])[0];
    expect(uncertainReceipt.code).toBe("publication_receipt_needs_reconcile");

    const incomplete = { ...candidate, locales: locales.slice(0, 6).map((l) => ({ ...l })) };
    expect(runCode(thursday, "Select eligible same-day manifest", [{ state: { ...state, candidates: [incomplete] }, now }])[0].code).toBe("no_eligible_set");
    const edited = { ...candidate, locales: locales.map((l) => l.locale === "en" ? { ...l, validated: false } : l) };
    expect(runCode(thursday, "Select eligible same-day manifest", [{ state: { ...state, candidates: [edited] }, now }])[0].code).toBe("no_eligible_set");
    const changedStatus = { ...candidate, status: "held" };
    expect(runCode(thursday, "Select eligible same-day manifest", [{ state: { ...state, candidates: [changedStatus] }, now }])[0].code).toBe("no_eligible_set");
    const late = runCode(thursday, "Select eligible same-day manifest", [{ state, now: "2026-12-18T03:00:00Z" }])[0];
    expect(late.code).toBe("no_eligible_set");
    expect(late.reasons[0].code).toBe("not_same_day_manifest");
    // Any weekday works for the daily opportunity (no Tuesday-only gate).
    const nextDayCandidate = { ...candidate, id: "cand-wed", manifest_date: "2026-12-16", created_at: "2026-12-16T00:30:00Z" };
    const weekdayFree = runCode(thursday, "Select eligible same-day manifest", [{ state: { ...state, candidates: [nextDayCandidate] }, now: "2026-12-16T02:00:00Z" }])[0];
    expect(weekdayFree).toMatchObject({ selected: true, publication_key: "seo-bao-quan-ca-phe-20261216" });
    const alreadyPublished = runCode(thursday, "Select eligible same-day manifest", [{ state: { ...state, receipts: [{ status: "published", candidate_id: "cand-day" }] }, now }])[0];
    expect(alreadyPublished.code).toBe("no_eligible_set");
    const dailyLimit = runCode(thursday, "Select eligible same-day manifest", [{ state: { ...state, receipts: [{ status: "published", candidate_id: "cand-old", completed_at: "2026-12-17T02:05:00Z" }] }, now }])[0];
    expect(dailyLimit.code).toBe("daily_publication_limit");
    const duplicateSets = runCode(thursday, "Select eligible same-day manifest", [{ state: { ...state, candidates: [candidate, { ...candidate, id: "cand-2" }] }, now }])[0];
    expect(duplicateSets.code).toBe("multiple_eligible_sets");
  });

  it("renders localized captions/alt from imported licensed media and falls back to approved EPIC assets", () => {
    const sourceBrief = {
      base_slug: "bao-quan-ca-phe",
      facts: [{ id: "f1", text: "fact", source: "https://www.epicroastery.coffee/vi/roastery" }],
      assets: [
        { id: "ext-1", url: "https://upload.wikimedia.org/example.jpg", sourceImageUrl: "https://upload.wikimedia.org/example.jpg", sourcePageUrl: "https://commons.wikimedia.org/wiki/File:Example.jpg", organization: "Wikimedia Commons", author: "Example Author", rights: "cc-by", evidence: "CC BY 4.0", licenseUrl: "https://creativecommons.org/licenses/by/4.0/", changes: "cropped", alt: "External photo", approved: true, alt_i18n: { en: "External photo", vi: "Ảnh ngoài" } },
        { id: "epic-1", url: "/assets/espresso-machine.jpg", alt: "Máy pha cà phê", approved: true, credit: "EPIC Coffee Roaster", alt_i18n: { en: "Espresso machine", vi: "Máy pha cà phê" } },
      ],
    };
    const parsed = runCode(tuesday, "Parse media import", [mcpEnvelope({ assets: [{ id: "ext-1", status: "imported", asset_id: "media-1", attachment_id: 77, url: "https://admin.epicroastery.coffee/wp-content/uploads/2026/12/example.jpg", credit: "Example Author | Wikimedia Commons | https://creativecommons.org/licenses/by/4.0/ | cropped", rights: "cc-by", license_url: "https://creativecommons.org/licenses/by/4.0/", source_page_url: "https://commons.wikimedia.org/wiki/File:Example.jpg", changes: "cropped", alt: "External photo" }, { id: "epic-1", status: "epic_asset", url: "/assets/espresso-machine.jpg" }] })])[0];
    expect(parsed.ok).toBe(true);
    expect(parsed.media).toHaveLength(2);
    const draftMap = validDrafts();
    const validated = { ok: true, drafts: Object.entries(draftMap).map(([locale, draft]) => ({ locale, ...(draft as any) })) };
    const rendered = runCode(tuesday, "Render localized media captions", [parsed], {
      refs: {
        "Validate seven-locale drafts": [validated],
        "Select source-backed brief": [{ brief: sourceBrief }],
      },
    })[0];
    expect(rendered.media_manifest[0]).toMatchObject({ id: "ext-1", status: "imported", attachment_id: 77 });
    const viDraft = rendered.drafts.find((d: any) => d.locale === "vi");
    const enDraft = rendered.drafts.find((d: any) => d.locale === "en");
    expect(viDraft.content_html).toContain('<figure class="epic-seo-photo">');
    expect(viDraft.content_html).toContain('alt="Ảnh ngoài"');
    expect(viDraft.content_html).toContain('Ảnh: <a href="https://commons.wikimedia.org/wiki/File:Example.jpg"');
    expect(viDraft.content_html).toContain('rel="license');
    expect(enDraft.content_html).toContain('Photo:');
    expect(enDraft.content_html).toContain('alt="External photo"');
    expect(enDraft.content_html).toContain('CC BY 4.0');
    expect(viDraft.content_html).not.toContain('espresso-machine.jpg');

    const failedImport = runCode(tuesday, "Parse media import", [mcpEnvelope({ code: "hosts_not_configured" }, true)])[0];
    expect(failedImport).toMatchObject({ ok: false, media: [], error: "hosts_not_configured" });
    const fallback = runCode(tuesday, "Render localized media captions", [failedImport], {
      refs: {
        "Validate seven-locale drafts": [validated],
        "Select source-backed brief": [{ brief: sourceBrief }],
      },
    })[0];
    const fallbackVi = fallback.drafts.find((d: any) => d.locale === "vi");
    expect(fallbackVi.content_html).toContain('/assets/espresso-machine.jpg');
    expect(fallbackVi.content_html).toContain('Ảnh: EPIC Coffee Roaster');
    expect(fallbackVi.content_html).not.toContain('commons.wikimedia.org');
    expect(fallback.media_manifest.map((m: any) => m.id)).toEqual(["epic-1"]);
  });

  it("verifies HTML/canonical/content separately from sitemap and keeps Google index unknown", () => {
    const expected = [{
      locale: "vi",
      url: "https://www.epicroastery.coffee/vi/news/bao-quan-ca-phe",
      title: "Bảo quản hạt cà phê",
      post_id: 10,
    }];
    const goodPage = {
      url: expected[0].url,
      status: 200,
      html: { status: 200, canonical: expected[0].url, h1: expected[0].title, contentPresent: true, noindex: false },
    };
    const sitemap = { status: 200, urls: [expected[0].url] };
    const verify = (overrides: Record<string, any>) => runCode(thursday, "Evaluate public verification", [{
      publishedAt: "2026-12-17T02:00:00Z",
      checkedAt: "2026-12-17T02:15:00Z",
      expected,
      pages: [goodPage],
      sitemap,
      ...overrides,
    }])[0];

    const withinGrace = verify({
      pages: [{ url: expected[0].url, status: 404, html: { status: 404, canonical: "", h1: "", contentPresent: false, noindex: false } }],
      sitemap: { status: 200, urls: [] },
    });
    expect(withinGrace).toMatchObject({
      ok: false,
      actionable: false,
      profile: "propagation_grace",
      report: { html: "awaiting_propagation", sitemap: "awaiting_propagation", index: "unknown" },
      index: { status: "unknown", checked: false },
    });
    expect(withinGrace.html.awaiting).toEqual([expected[0].url]);
    expect(withinGrace.sitemap.awaiting).toEqual([expected[0].url]);

    const afterGrace = verify({
      checkedAt: "2026-12-17T03:30:00Z",
      pages: [{ url: expected[0].url, status: 500, html: { status: 500, canonical: "", h1: "", contentPresent: false, noindex: false } }],
      sitemap: { status: 200, urls: [] },
    });
    expect(afterGrace).toMatchObject({ ok: false, actionable: true, report: { html: "fail", sitemap: "missing", index: "unknown" } });
    expect(afterGrace.html.failures[0].reason).toBe("http_500");
    expect(afterGrace.sitemap.missing[0].reason).toBe("sitemap_missing");

    const good = verify({ checkedAt: "2026-12-17T03:30:00Z" });
    expect(good).toMatchObject({ ok: true, actionable: false, report: { html: "pass", sitemap: "present", index: "unknown" }, index: { status: "unknown" } });

    const onlySitemapMissing = verify({ checkedAt: "2026-12-17T03:30:00Z", sitemap: { status: 200, urls: [] } });
    expect(onlySitemapMissing).toMatchObject({ ok: false, actionable: true, report: { html: "pass", sitemap: "missing", index: "unknown" } });

    const sitemapFailed = verify({ checkedAt: "2026-12-17T03:30:00Z", sitemap: { status: 500, urls: [] } });
    expect(sitemapFailed.sitemap.missing[0].reason).toBe("sitemap_fetch_failed");

    const noindex = verify({
      checkedAt: "2026-12-17T03:30:00Z",
      pages: [{ ...goodPage, html: { ...goodPage.html, noindex: true } }],
    });
    expect(noindex.robots.noindex_detected).toEqual([expected[0].url]);
    expect(noindex.actionable).toBe(true);

    const mismatch = verify({
      checkedAt: "2026-12-17T03:30:00Z",
      pages: [{ ...goodPage, html: { ...goodPage.html, canonical: "https://www.epicroastery.coffee/vi/news/other" } }],
    });
    expect(mismatch.html.failures[0].reason).toBe("canonical_h1_or_content_mismatch");

    const verifyRequests = runCode(thursday, "Prepare verify requests", [{
      state: {
        ...baseState,
        receipts: [{
          status: "published",
          completed_at: "2026-12-21T02:07:59+00:00",
          posts: [
            { locale: "vi", post_id: 1, wordpress_slug: "xuong-rang-ca-phe-sai-gon", status: "publish" },
            { locale: "en", post_id: 2, wordpress_slug: "xuong-rang-ca-phe-sai-gon-en", status: "publish" },
          ],
        }],
      },
      now: "2026-12-21T02:15:00Z",
    }]);
    expect(verifyRequests.map((r: any) => r.url)).toEqual([
      "https://www.epicroastery.coffee/vi/news/xuong-rang-ca-phe-sai-gon",
      "https://www.epicroastery.coffee/en/news/xuong-rang-ca-phe-sai-gon",
      "https://www.epicroastery.coffee/sitemap.xml",
    ]);

    const mergedWorkflowInput = runCode(thursday, "Merge verification responses", [
      { statusCode: 200, body: `<html><head><link rel="canonical" href="${expected[0].url}"></head><body><h1>${expected[0].title}</h1><p>${"Nội dung bài viết đủ dài. ".repeat(60)}</p></body></html>` },
      { statusCode: 200, body: `<urlset><url><loc>${expected[0].url}</loc></url></urlset>` },
    ], {
      refs: {
        "Prepare verify requests": [
          { url: expected[0].url, kind: "html", locale: "vi", expected, verification: { publishedAt: "2026-12-17T02:00:00Z", checkedAt: "2026-12-17T03:30:00Z", expected, profile: "recheck" } },
          { url: "https://www.epicroastery.coffee/sitemap.xml", kind: "sitemap", locale: "all", expected: null, verification: { publishedAt: "2026-12-17T02:00:00Z", checkedAt: "2026-12-17T03:30:00Z", expected, profile: "recheck" } },
        ],
      },
    });
    expect(mergedWorkflowInput).toHaveLength(2);
    const evaluated = runCode(thursday, "Evaluate propagation recheck", mergedWorkflowInput)[0];
    expect(evaluated).toMatchObject({ ok: true, report: { html: "pass", sitemap: "present", index: "unknown" } });
  });

  it("emits 28 and 56 day reviews when due without duplicating completed reviews", () => {
    const reviews = [{
      candidateId: "cand-1",
      baseSlug: "bao-quan-ca-phe",
      publishedAt: "2026-10-01T02:00:00Z",
      review_28_completed: false,
      review_56_completed: false,
    }, {
      candidateId: "cand-recent",
      baseSlug: "moi",
      publishedAt: "2026-12-10T02:00:00Z",
    }];
    const due = runCode(thursday, "Select 28/56-day reviews", [{ reviews, now: "2026-12-20T02:00:00Z" }])[0];
    expect(due.checked_on).toBe("2026-12-20");
    expect(due.due.map((item: any) => [item.candidate_id, item.days])).toEqual([["cand-1", 28], ["cand-1", 56]]);
    const partiallyCompleted = runCode(thursday, "Select 28/56-day reviews", [{
      reviews: [{ ...reviews[0], review_28_completed: true }],
      now: "2026-12-20T02:00:00Z",
    }])[0];
    expect(partiallyCompleted.due.map((item: any) => item.days)).toEqual([56]);
    const early = runCode(thursday, "Select 28/56-day reviews", [{
      reviews: [{ ...reviews[0], publishedAt: "2026-12-10T02:00:00Z" }],
      now: "2026-12-20T02:00:00Z",
    }])[0];
    expect(early.due_count).toBe(0);
    expect(early.next_steps).toEqual([]);
  });

  it("targets 2-3 distinct campaign posts on reserved Vietnam-local weekdays with finite backlog pacing and cutoff", () => {
    const campaignBriefs = briefCatalog.briefs.filter((item: any) => item.campaign_id === "jan-2027-machine-rental");
    const combinedGsc = { json: { gsc: { current: completeWindow("2026-11-20", "2026-12-17", []), previous: completeWindow("2026-10-23", "2026-11-19", []) } } };
    const campaignState = (publishedCount: number, usedBriefs: any[], scheduled: any[] = []) => {
      const usedSlugs = usedBriefs.map((item) => item.base_slug);
      const candidates = usedBriefs.map((item, index) => ({
        id: `cand-campaign-${index}`,
        status: "published",
        base_slug: item.base_slug,
        intent_key: item.keyword_primary,
        campaign_id: "jan-2027-machine-rental",
        locales: [],
      }));
      return {
        ...baseState,
        candidates: scheduled.length ? [...candidates, ...scheduled] : candidates,
        receipts: [],
        scheduled_publications: scheduled.map((item: any) => ({ candidate_id: item.id, schedule_day: item.scheduled_day, status: item.scheduled_status })),
        campaign_weekly: {
          timezone: "Asia/Ho_Chi_Minh",
          week_starts_on: "monday",
          weeks: [{
            week_start: "2026-12-21",
            week_end: "2026-12-27",
            campaigns: {
              "jan-2027-machine-rental": {
                campaign_id: "jan-2027-machine-rental",
                published_count: publishedCount,
                published: usedSlugs.map((slug: string) => ({ base_slug: slug, publication_day: "2026-12-22" })),
              },
            },
          }],
          campaign_totals: { "jan-2027-machine-rental": publishedCount },
        },
      };
    };
    const selectAt = (date: string, state: any) => runCode(tuesday, "Select source-backed brief", [combinedGsc.json], {
      refs: {
        "Check blockers & plan inventory": [{ blocked: false, state }],
        "Accumulate inventory pages": [{ inventory: { items: [] } }],
      },
      now: new Date(date),
    })[0];

    // Wednesday Dec 23 is a reserved slot (Mon/Wed/Sat); one announcement was
    // already published Tuesday, so the next distinct campaign brief is selected.
    const wed = selectAt("2026-12-23T00:00:00Z", campaignState(1, [campaignBriefs[0]]));
    expect(wed.brief).toMatchObject({ campaign_id: "jan-2027-machine-rental", base_slug: campaignBriefs[1].base_slug });
    expect(wed.selection_mode).toBe("campaign_reserved_slot");
    expect(wed.campaign_context.weekly).toMatchObject({
      week_start: "2026-12-21", week_end: "2026-12-27", published_count: 1,
      target_min: 2, target_max: 3, remaining_weeks: 6, backlog_remaining: 11,
    });
    expect(wed.campaign_context.eligible).toBe(true);

    // Thursday Dec 24 is not reserved: non-campaign opportunity remains available.
    const thu = selectAt("2026-12-24T00:00:00Z", campaignState(1, [campaignBriefs[0]]));
    expect(thu.brief.campaign_id).toBeUndefined();
    expect(thu.selection_mode).toBe("non_campaign_day");
    expect(thu.campaign_context.weekly.defer_reason).toBe("not_reserved_weekday");

    // Saturday Dec 26 is reserved, but with 2 campaign posts already published
    // and 10 briefs left for 5 future weeks, an optional third would starve the
    // finite backlog; pacing preserves 2/week through Jan 31 and falls back.
    const sat = selectAt("2026-12-26T00:00:00Z", campaignState(2, [campaignBriefs[0], campaignBriefs[1]]));
    expect(sat.brief.campaign_id).toBeUndefined();
    expect(sat.campaign_context.eligible).toBe(false);
    expect(sat.campaign_context.weekly.defer_reason).toBe("weekly_pacing_preserves_backlog_through_campaign_end");

    // A staged set for today blocks drafting another set without touching the cap.
    const scheduledTodayState = campaignState(1, [campaignBriefs[0]], [{
      id: "cand-staged", status: "scheduled", scheduled_day: "2026-12-22", scheduled_status: "staged",
      base_slug: campaignBriefs[2].base_slug, intent_key: campaignBriefs[2].keyword_primary,
    }]);
    const blocked = selectAt("2026-12-22T00:00:00Z", scheduledTodayState);
    expect(blocked).toMatchObject({ brief: null, code: "scheduled_publication_today" });
    const evaluatedBlocked = runCode(tuesday, "Evaluate daily opportunity", [{
      state: scheduledTodayState, inventory: { items: [] }, gsc: combinedGsc.json.gsc, now: "2026-12-22T00:00:00Z", brief: null,
    }])[0];
    expect(evaluatedBlocked).toMatchObject({ selected: false, code: "scheduled_publication_today" });

    // After Jan 31, 2027 expired campaign briefs are never selected.
    const usedNonCampaign = briefCatalog.briefs.filter((item: any) => !item.campaign_id);
    const afterEnd = selectAt("2027-02-01T00:00:00Z", {
      ...campaignState(0, []),
      candidates: usedNonCampaign.map((item: any, index: number) => ({ id: `c-${index}`, status: "published", base_slug: item.base_slug, intent_key: item.keyword_primary })),
    });
    expect(afterEnd).toMatchObject({ brief: null, code: "no_unused_approved_brief" });
    expect(afterEnd.campaign_context).toBeNull();
  });

  it("enforces localized campaign CTA routes, validity and factual prices in draft validation", () => {
    const campaignBrief = briefCatalog.briefs.find((item: any) => item.campaign_id === "jan-2027-machine-rental");
    const buildContent = (locale: string, brief: any) => {
      const related = brief.related_links;
      return `<p>EPIC Coffee Roaster roasts small batches weekly and prepares clear equipment rental terms for cafés. ${"Thông tin có căn cứ từ dữ kiện đã duyệt. ".repeat(5)}</p>
<p>Mức thuê ưu đãi 1.500.000 ₫/tháng áp dụng khi dùng cà phê EPIC, còn mức tiêu chuẩn là 1.800.000 ₫/tháng.</p>
<h2 id="criteria">Tiêu chí</h2><p>Đối chiếu tiền cọc 10.000.000 ₫ và hợp đồng 6 tháng trước khi quyết định.</p>
<ul><li>Xác nhận mức thuê</li><li>Xác nhận tiền cọc</li><li>Xác nhận thời hạn hợp đồng</li><li>Xác nhận bảo hành khi mua máy</li></ul>
<h2 id="steps">Các bước</h2><p>Chuẩn bị nhu cầu và đọc kỹ điều kiện đã công bố.</p><ol><li>Xác định mức thuê phù hợp</li><li>Chuẩn bị tiền cọc</li><li>Đối chiếu hợp đồng 6 tháng</li><li>Ghi nhận bảo hành bán hàng 1 năm nếu mua máy</li></ol>
<h2 id="market">Góc nhìn thị trường</h2><p>According to the USDA Foreign Agricultural Service Vietnam Coffee Annual (VM2026-0016, 20 May 2026), domestic coffee consumption continues to grow.</p>
<table><thead><tr><th>Phương án</th><th>Giá</th></tr></thead><tbody><tr><td>Thuê EPIC Coffee</td><td>1.500.000 ₫/tháng</td></tr><tr><td>Thuê tiêu chuẩn</td><td>1.800.000 ₫/tháng</td></tr></tbody></table>
<h2 id="why">Vì sao chọn EPIC</h2><p>Đọc thêm <a class="journey-link" href="/${locale}/news/${related[0]}">hướng dẫn liên quan</a> và <a class="journey-link" href="/${locale}/news/${related[1]}">kinh nghiệm chọn máy</a>.</p>
<div class="wp-block-buttons"><div class="wp-block-button"><a class="wp-block-button__link" href="${brief.cta_path_i18n[locale]}">${brief.cta_label_i18n[locale]}</a></div></div>`;
    };
    const buildDrafts = (brief: any) => Object.fromEntries(locales.map((locale) => [locale, {
      title: `Thuê máy pha cà phê tự động ${locale}`,
      excerpt: `Điều kiện thuê máy pha cà phê tự động tháng 1/2027 cho quán (${locale}).`,
      content_html: buildContent(locale, brief),
      sourceIds: brief.facts.map((fact: any) => fact.id),
      assetIds: brief.assets.map((asset: any) => asset.id),
      slug: locale === "vi" ? brief.base_slug : `${brief.base_slug}-${locale}`,
    }]));
    const input = { brief: campaignBrief, base_slug: campaignBrief.base_slug, drafts: buildDrafts(campaignBrief), evaluations: validEvaluations(), correctionPass: 0 };
    expect(runCode(tuesday, "Validate seven-locale drafts", [input])[0]).toMatchObject({ ok: true, locale_count: 7 });

    const inventedPrice = buildDrafts(campaignBrief);
    inventedPrice.vi.content_html = inventedPrice.vi.content_html.replace("1.500.000 ₫/tháng", "1.234.000 ₫/tháng");
    expect(runCode(tuesday, "Validate seven-locale drafts", [{ ...input, drafts: inventedPrice }])[0].errors.some((e: any) => e.code === "unsupported_price_or_currency")).toBe(true);

    const wrongLocaleBrief = JSON.parse(JSON.stringify(campaignBrief));
    wrongLocaleBrief.cta_path_i18n.en = wrongLocaleBrief.cta_path_i18n.vi;
    const wrongLocaleCta = buildDrafts(wrongLocaleBrief);
    expect(runCode(tuesday, "Validate seven-locale drafts", [{ ...input, brief: wrongLocaleBrief, drafts: wrongLocaleCta }])[0].errors.some((e: any) => e.code === "invalid_cta_locale_route")).toBe(true);

    const nonPromotionCta = JSON.parse(JSON.stringify(campaignBrief));
    nonPromotionCta.cta_path_i18n = Object.fromEntries(locales.map((locale) => [locale, `/${locale}/wholesale`]));
    const wholesaleDrafts = buildDrafts(nonPromotionCta);
    expect(runCode(tuesday, "Validate seven-locale drafts", [{ ...input, brief: nonPromotionCta, drafts: wholesaleDrafts }])[0].errors.some((e: any) => e.code === "campaign_cta_route_invalid")).toBe(true);

    const noValidity = JSON.parse(JSON.stringify(campaignBrief));
    delete noValidity.valid_until;
    expect(runCode(tuesday, "Validate seven-locale drafts", [{ ...input, brief: noValidity }])[0].errors.some((e: any) => e.code === "campaign_validity_missing")).toBe(true);
  });

  it("selects a due staged publication, rejects future or expired scheduled sets, and checks localized CTA routes", () => {
    const validatedLocales = locales.map((locale) => ({
      locale, validated: true, status: "validated", content_hash: "a".repeat(64),
      slug: locale === "vi" ? "bao-quan-ca-phe" : `bao-quan-ca-phe-${locale}`,
    }));
    const scheduled = {
      id: "cand-scheduled", base_slug: "bao-quan-ca-phe", baseSlug: "bao-quan-ca-phe", intent_key: "bao-quan",
      status: "scheduled", scheduled_day: "2026-12-17", scheduled_status: "staged",
      brief_hash: "b".repeat(64), briefHash: "b".repeat(64), created_at: "2026-12-17T00:30:00Z",
      action: "create", campaign_id: "jan-2027-machine-rental", valid_until: "2027-01-31", locales: validatedLocales,
    };
    const state = { ...baseState, candidates: [scheduled], receipts: [] };
    const selected = runCode(thursday, "Select eligible same-day manifest", [{ state, now: "2026-12-17T02:00:00Z" }])[0];
    expect(selected).toMatchObject({
      selected: true, scheduled_publication: true, schedule_day: "2026-12-17",
      publication_key: "seo-bao-quan-ca-phe-20261217",
    });
    expect(selected.publish_parameters.candidate_id).toBe("cand-scheduled");
    const preparedPublish = runCode(thursday, "Prepare publish request", [selected])[0];
    expect(preparedPublish.rpc_parameters.candidate_id).toBe("cand-scheduled");
    const late = runCode(thursday, "Select eligible same-day manifest", [{ state, now: "2026-12-16T02:00:00Z" }])[0];
    expect(late.code).toBe("no_eligible_set");
    expect(late.reasons[0].code).toBe("scheduled_not_due");
    const expired = runCode(thursday, "Select eligible same-day manifest", [{ state: { ...state, candidates: [{ ...scheduled, valid_until: "2026-12-16" }] }, now: "2026-12-17T02:00:00Z" }])[0];
    expect(expired.reasons[0].code).toBe("campaign_expired");
    const invalid = runCode(thursday, "Select eligible same-day manifest", [{ state: { ...state, candidates: [{ ...scheduled, scheduled_day: "" }] }, now: "2026-12-17T02:00:00Z" }])[0];
    expect(invalid.reasons[0].code).toBe("invalid_scheduled_state");

    const posts = locales.map((locale, index) => ({
      locale, post_id: index + 1, wordpress_slug: locale === "vi" ? "bao-quan-ca-phe" : `bao-quan-ca-phe-${locale}`, status: "publish",
    }));
    const ctaPath = Object.fromEntries(locales.map((locale) => [locale, `/${locale}/promotion/thue-may-pha-che-tu-dong-2027`]));
    const candidate = {
      id: "cand-cta", campaign_id: "jan-2027-machine-rental", cta_path_i18n: ctaPath,
      locales: locales.map((locale) => ({ locale, title: `Article title ${locale}`, validated: true, status: "validated", content_hash: "a".repeat(64) })),
    };
    const verifyState = {
      ...baseState,
      receipts: [{ status: "published", candidate_id: "cand-cta", completed_at: "2026-12-17T02:05:00Z", posts }],
      candidates: [candidate],
    };
    const requests = runCode(thursday, "Prepare verify requests", [{ state: verifyState, now: "2026-12-17T03:40:00Z" }]);
    expect(requests.filter((r: any) => r.kind === "cta").map((r: any) => r.url)).toEqual(
      locales.map((locale) => `https://www.epicroastery.coffee/${locale}/promotion/thue-may-pha-che-tu-dong-2027`),
    );
    const verification = requests[0].verification;
    const expected = requests.filter((r: any) => r.kind === "html").map((r: any) => r.expected);
    const evalInput = [
      ...expected.map((item: any) => ({
        url: item.url, kind: "html", expected: item, locale: item.locale, verification, statusCode: 200,
        body: `<html><head><link rel="canonical" href="${item.url}"></head><body><h1>${item.title}</h1><p>${"Nội dung bài viết đủ dài. ".repeat(60)}</p></body></html>`,
      })),
      {
        url: "https://www.epicroastery.coffee/sitemap.xml", kind: "sitemap", expected: null, locale: "all", verification,
        statusCode: 200, body: `<urlset>${expected.map((item: any) => `<url><loc>${item.url}</loc></url>`).join("")}</urlset>`,
      },
      ...requests.filter((r: any) => r.kind === "cta").map((r: any) => ({ url: r.url, kind: "cta", expected: null, locale: r.locale, verification, statusCode: 200, body: "" })),
    ];
    const good = runCode(thursday, "Evaluate public verification", evalInput)[0];
    expect(good).toMatchObject({ ok: true, actionable: false, cta: { passed: true, checked: 7 }, report: { cta: "pass" } });
    const failedInput = evalInput.map((item: any) => item.kind === "cta" && item.locale === "ja" ? { ...item, statusCode: 500 } : item);
    const failed = runCode(thursday, "Evaluate public verification", failedInput)[0];
    expect(failed.ok).toBe(false);
    expect(failed.actionable).toBe(true);
    expect(failed.cta.failures[0].reason).toBe("http_500");
    const missingCtaState = { ...verifyState, candidates: [{ ...candidate, cta_path_i18n: {} }] };
    const missingRequests = runCode(thursday, "Prepare verify requests", [{ state: missingCtaState, now: "2026-12-17T03:40:00Z" }]);
    const missingEval = [
      ...missingRequests[0].verification.expected.map((item: any) => ({
        url: item.url, kind: "html", expected: item, locale: item.locale, verification: missingRequests[0].verification, statusCode: 200,
        body: `<html><head><link rel="canonical" href="${item.url}"></head><body><h1>${item.title}</h1><p>${"Nội dung bài viết đủ dài. ".repeat(60)}</p></body></html>`,
      })),
      { url: "https://www.epicroastery.coffee/sitemap.xml", kind: "sitemap", expected: null, locale: "all", verification: missingRequests[0].verification, statusCode: 200, body: `<urlset>${missingRequests[0].verification.expected.map((item: any) => `<url><loc>${item.url}</loc></url>`).join("")}</urlset>` },
    ];
    const missingResult = runCode(thursday, "Evaluate public verification", missingEval)[0];
    expect(missingResult.ok).toBe(false);
    expect(missingResult.cta.failures[0].reason).toBe("missing_cta_route_contract");
  });

  it("loops inventory pagination through Prepare inventory request and accumulates four pages (374 items)", () => {
    expect(tuesday.connections["Next inventory page"].main[0][0].node).toBe("Prepare inventory request");
    expect(tuesday.connections["Prepare inventory request"].main[0][0].node).toBe("Fetch journal inventory");
    const store: Record<string, any> = {};
    const pageSizes = [100, 100, 100, 74];
    let postId = 1;
    let last: any = null;
    let thirdPage: any = null;
    const expectedTotals = [100, 200, 300, 374];
    for (let index = 0; index < pageSizes.length; index += 1) {
      const page = index + 1;
      const items = Array.from({ length: pageSizes[index] }, () => {
        const id = postId++;
        return { post_id: id, base_slug: `post-${id}`, locale: "vi", status: "publish", intent_key: `post-${id}`, destination_url: `https://www.epicroastery.coffee/vi/news/post-${id}` };
      });
      const metadata = runCode(tuesday, "Attach inventory page metadata", [mcpEnvelope({
        page, per_page: 100, total: 374, has_more: page < 4, statuses: ["publish"], items,
      })], {
        refs: { "Prepare inventory request": [{ page: 1, statuses: ["publish"], per_page: 100 }] },
      })[0];
      expect(metadata.page).toBe(page);
      // Even if the stale request page were 1, the payload page must win in accumulation.
      const accumulated = runCode(tuesday, "Accumulate inventory pages", [{ ...metadata, page: 1 }], { store })[0];
      expect(accumulated.page).toBe(page);
      expect(accumulated.hasMore).toBe(page < 4);
      expect(accumulated.inventory.items).toHaveLength(expectedTotals[index]);
      if (page < 4) expect(accumulated.nextPage).toBe(page + 1);
      if (page === 3) thirdPage = accumulated;
      last = accumulated;
    }
    expect(last.hasMore).toBe(false);
    expect(last.inventory.items).toHaveLength(374);
    expect(new Set(last.inventory.items.map((item: any) => item.post_id)).size).toBe(374);
    const next = runCode(tuesday, "Next inventory page", [thirdPage])[0];
    expect(next).toMatchObject({ page: 4, statuses: ["publish"], per_page: 100 });
  });

  it("keeps every AI call at or below 8000 max_tokens and translates six locales per locale", () => {
    for (const workflow of [tuesday, thursday]) {
      const raw = JSON.stringify(workflow);
      expect(raw).not.toContain("16000");
      for (const n of workflow.nodes) {
        if (n.type === "n8n-nodes-base.code") {
          for (const match of String(n.parameters.jsCode).matchAll(/max_tokens\s*:\s*(\d+)/g)) {
            expect(Number(match[1]), `${n.name} max_tokens`).toBeLessThanOrEqual(8000);
          }
        }
        if (n.type === "n8n-nodes-base.httpRequest" && String(n.parameters.url || "").includes("api.deepseek.com")) {
          expect(String(n.parameters.body)).toContain("8000");
          expect(String(n.parameters.body)).toContain("Math.min(");
        }
      }
    }
    const selected = { selected: true, brief, evidence: facts, base_slug: "bao-quan-ca-phe", action: "create" };
    const drafts = validDrafts();
    const promptItems = runCode(tuesday, "Prepare translation prompt", [{ passed: true, judgePassed: true }], {
      refs: {
        "Evaluate daily opportunity": [selected],
        "Evaluate VI generation": [{ ok: true, vi_draft: drafts.vi, attempt: 1, maxAttempts: 3 }],
      },
    });
    expect(promptItems).toHaveLength(6);
    expect(promptItems.map((item: any) => item.locale)).toEqual(["en", "ru", "hi", "zh", "ko", "ja"]);
    for (const item of promptItems) {
      expect(item.max_tokens).toBe(6000);
      expect(String(item.messages[1].content)).toContain(`/${item.locale}/wholesale`);
      expect(String(item.messages[0].content)).toContain(`into ${item.locale} only`);
    }
    const responses = promptItems.map((request: any) => ({ choices: [{ message: { content: JSON.stringify(drafts[request.locale]) } }] }));
    const validated = runCode(tuesday, "Validate translated locales", responses, {
      refs: { "Prepare translation prompt": promptItems },
    })[0];
    expect(validated).toMatchObject({ ok: true, locale_count: 6 });
    expect(Object.keys(validated.translations)).toEqual(["en", "ru", "hi", "zh", "ko", "ja"]);
    const malformed = [...responses];
    malformed[2] = { choices: [{ message: { content: "{not-json" } }] };
    const malformedResult = runCode(tuesday, "Validate translated locales", malformed, {
      refs: { "Prepare translation prompt": promptItems },
    })[0];
    expect(malformedResult.ok).toBe(false);
    expect(malformedResult.errors[0]).toMatchObject({ locale: "hi", retryable: true });
    const assembled = runCode(tuesday, "Assemble translated drafts", [validated], {
      refs: { "Evaluate VI generation": [{ ok: true, vi_draft: drafts.vi, attempt: 1, maxAttempts: 3 }] },
    })[0];
    expect(Object.keys(assembled.translations)).toEqual(["en", "ru", "hi", "zh", "ko", "ja"]);
    expect(assembled.vi.slug).toBe("bao-quan-ca-phe");
    const evalPrompt = runCode(tuesday, "Prepare locale evaluation prompt", [assembled], {
      refs: {
        "Evaluate daily opportunity": [selected],
        "Evaluate VI generation": [{ ok: true, vi_draft: drafts.vi, attempt: 1, maxAttempts: 3 }],
      },
    })[0];
    expect(evalPrompt.max_tokens).toBe(4000);
  });

  it("classifies AI billing/auth failures as terminal and 429/502/malformed output as retryable", () => {
    const evaluate = (raw: any, attempt = 1) => runCode(tuesday, "Evaluate VI generation", [raw], {
      refs: { "Prepare VI generation prompt": [{ attempt, maxAttempts: 3, vi_attempt: attempt }] },
    })[0];
    const billing = evaluate({ statusCode: 402, body: { error: { message: "Insufficient Balance", code: "insufficient_balance" } } });
    expect(billing).toMatchObject({ ok: false, event: "billing", errorType: "billing", retryable: false, canRetry: false, httpStatus: 402 });
    const auth = evaluate({ statusCode: 401, body: { error: { message: "Authentication Fails", code: "invalid_api_key" } } });
    expect(auth).toMatchObject({ ok: false, errorType: "auth", retryable: false, canRetry: false, httpStatus: 401 });
    const rateLimited = evaluate({ statusCode: 429, body: { error: { message: "Rate limit reached", code: "rate_limit" } } });
    expect(rateLimited).toMatchObject({ ok: false, errorType: "rate_limited", retryable: true, canRetry: true, httpStatus: 429 });
    const exhausted = evaluate({ statusCode: 429, body: { error: { message: "Rate limit reached" } } }, 3);
    expect(exhausted).toMatchObject({ ok: false, errorType: "rate_limited", retryable: true, canRetry: false });
    const gateway = evaluate({ statusCode: 502, body: { error: { message: "Bad gateway" } } });
    expect(gateway).toMatchObject({ ok: false, errorType: "upstream_502", retryable: true, canRetry: true, httpStatus: 502 });
    const malformed = evaluate({ choices: [{ message: { content: "{not valid json" } }] });
    expect(malformed).toMatchObject({ ok: false, errorType: "malformed_json", retryable: true, canRetry: true, httpStatus: 200 });
    const empty = evaluate({ choices: [{ message: { content: "" } }] });
    expect(empty).toMatchObject({ ok: false, errorType: "malformed_json", errorCode: "EMPTY_AI_OUTPUT", retryable: true, canRetry: true });
    const good = evaluate({ choices: [{ message: { content: JSON.stringify(validDrafts().vi) } }] });
    expect(good).toMatchObject({ ok: true, canRetry: false });
    expect(good.vi_draft.title).toBe(validDrafts().vi.title);
    expect(tuesday.connections["VI draft can retry?"].main[0][0].node).toBe("Wait before VI retry");
    expect(tuesday.connections["VI draft can retry?"].main[1][0].node).toBe("Report AI blocker");
    expect(tuesday.connections["Wait before VI retry"].main[0][0].node).toBe("Add VI retry feedback");
    expect(tuesday.connections["Add VI retry feedback"].main[0][0].node).toBe("Prepare VI generation prompt");
  });

  it("retries transient VI judge errors and regenerates VI with judge rejection feedback", () => {
    const selected = { selected: true, brief, evidence: facts, base_slug: "bao-quan-ca-phe", action: "create" };
    const judgePrepared = (viAttempt: number, judgeAttempt = 1) => ({
      refs: {
        "Prepare VI evaluation prompt": [{
          judge_attempt: judgeAttempt, maxJudgeAttempts: 2,
          vi_attempt: viAttempt, attempt: viAttempt, maxAttempts: 3,
        }],
      },
    });
    const judgeResponse = (payload: any) => ({ choices: [{ message: { content: JSON.stringify(payload) } }] });
    const rejected = runCode(tuesday, "Parse VI evaluation", [judgeResponse({
      passed: false, issues: ["missing CTA", "shallow copy"], score: 35,
    })], judgePrepared(1))[0];
    expect(rejected).toMatchObject({
      passed: false, judgePassed: false, errorType: "judge_rejected", errorCode: "VI_JUDGE_REJECTED",
      retry_vi: true, retry_judge: false, next_action: "regenerate", blocked: false,
      vi_attempt: 1, maxAttempts: 3,
    });
    expect(rejected.issues).toEqual(["missing CTA", "shallow copy"]);

    const feedback = runCode(tuesday, "Add VI retry feedback", [rejected])[0];
    expect(feedback).toMatchObject({ vi_attempt: 2, attempt: 2 });
    expect(feedback.vi_feedback).toContain("missing CTA");
    expect(feedback.vi_feedback).toContain("shallow copy");

    const retryPrompt = runCode(tuesday, "Prepare VI generation prompt", [feedback], {
      refs: { "Evaluate daily opportunity": [selected] },
    })[0];
    expect(retryPrompt).toMatchObject({ attempt: 2, maxAttempts: 3, max_tokens: 8000 });
    expect(JSON.stringify(retryPrompt.messages)).toContain("missing CTA");

    const finalRejection = runCode(tuesday, "Parse VI evaluation", [judgeResponse({ passed: false, issues: ["still shallow"], score: 30 })], judgePrepared(3))[0];
    expect(finalRejection).toMatchObject({ passed: false, retry_vi: false, next_action: "blocked", blocked: true });
    const blocker = runCode(tuesday, "Report AI blocker", [finalRejection])[0];
    expect(blocker).toMatchObject({ status: "ai_blocked", blocked: true, code: "VI_JUDGE_REJECTED", errorType: "judge_rejected", issues: ["still shallow"] });

    const transient = runCode(tuesday, "Parse VI evaluation", [{ statusCode: 429, body: { error: { message: "Too many requests" } } }], judgePrepared(1, 1))[0];
    expect(transient).toMatchObject({ passed: false, retry_judge: true, canRetryJudge: true, next_action: "judge_retry", blocked: false });
    const transientExhausted = runCode(tuesday, "Parse VI evaluation", [{ statusCode: 502, body: { error: { message: "Bad gateway" } } }], judgePrepared(1, 2))[0];
    expect(transientExhausted).toMatchObject({ passed: false, retry_judge: false, canRetryJudge: false, next_action: "blocked", blocked: true });

    expect(tuesday.connections["VI judge passed?"].main[0][0].node).toBe("Prepare translation prompt");
    expect(tuesday.connections["VI judge transient?"].main[0][0].node).toBe("Wait before VI judge retry");
    expect(tuesday.connections["Wait before VI judge retry"].main[0][0].node).toBe("Prepare VI evaluation prompt");
    expect(tuesday.connections["VI judge can regenerate?"].main[0][0].node).toBe("Wait before VI retry");
    expect(tuesday.connections["VI judge can regenerate?"].main[1][0].node).toBe("Report AI blocker");
    expect(tuesday.connections["VI judge passed?"].main[1][0].node).toBe("VI judge transient?");
  });

  it("stops with save_draft_failed when any of the seven Save locale draft calls fails", () => {
    const requests = locales.map((locale) => ({
      idempotency_key: "seo-claim-bao-quan-ca-phe-2026-12-17",
      expected_brief_hash: "b".repeat(64),
      locale,
    }));
    const successResponses = locales.map((locale) => mcpEnvelope({ ok: true, locale, content_hash: "h-".repeat(8) }));
    const ok = runCode(tuesday, "Collect saved draft hashes", successResponses, {
      refs: { "Split locale drafts": requests },
    })[0];
    expect(ok).toMatchObject({ ok: true, status: "drafts_saved" });
    expect(ok.saved).toHaveLength(7);
    expect(ok.idempotency_key).toBe("seo-claim-bao-quan-ca-phe-2026-12-17");

    const failedResponses = [...successResponses];
    failedResponses[4] = mcpEnvelope({ code: "db_write_failed", message: "Database error" }, true);
    const failed = runCode(tuesday, "Collect saved draft hashes", failedResponses, {
      refs: { "Split locale drafts": requests },
    })[0];
    expect(failed).toMatchObject({ ok: false, status: "save_draft_failed", code: "save_draft_failed" });
    expect(failed.errors[0]).toMatchObject({ locale: "zh", code: "db_write_failed" });
    const report = runCode(tuesday, "Report save draft blocker", [failed])[0];
    expect(report).toMatchObject({ status: "save_draft_failed", blocked: true, code: "save_draft_failed" });
    const missingOne = runCode(tuesday, "Collect saved draft hashes", successResponses.slice(0, 6), {
      refs: { "Split locale drafts": requests },
    })[0];
    expect(missingOne).toMatchObject({ ok: false, code: "save_draft_failed" });
    expect(tuesday.connections["Collect saved draft hashes"].main[0][0].node).toBe("Draft saves ok?");
    expect(tuesday.connections["Draft saves ok?"].main[0][0].node).toBe("Validate draft set");
    expect(tuesday.connections["Draft saves ok?"].main[1][0].node).toBe("Report save draft blocker");
  });

  it("fixes buildThursday MCP get-state bodies without writing body onto schedule triggers", () => {
    const schedules = thursday.nodes.filter((n) => n.type === "n8n-nodes-base.scheduleTrigger");
    expect(schedules.length).toBe(5);
    for (const schedule of schedules) {
      expect(schedule.parameters.body).toBeUndefined();
      expect(schedule.parameters.rule.interval[0].expression).toBeTruthy();
    }
    for (const name of ["Read state for publish", "Read state for verify", "Read state for recheck", "Read state for reviews"]) {
      const mcp = node(thursday, name);
      expect(mcp.type).toBe("n8n-nodes-base.httpRequest");
      expect(String(mcp.parameters.body)).toContain('"mcp-adapter-execute-ability"');
      expect(String(mcp.parameters.body)).toContain('"epic-seo/get-state"');
    }
  });

  it("replenishes ten source-backed evergreen briefs and selects one on Saturday 2026-12-26 after the first three are used", () => {
    expect(briefCatalog.version).toBe("2026-12-26.2");
    const nonCampaign = briefCatalog.briefs.filter((item: any) => !item.campaign_id);
    const campaignBriefs = briefCatalog.briefs.filter((item: any) => item.campaign_id === "jan-2027-machine-rental");
    expect(nonCampaign).toHaveLength(13);
    expect(campaignBriefs).toHaveLength(12);
    expect(nonCampaign.slice(0, 3).map((item: any) => item.base_slug)).toEqual([
      "xuong-rang-ca-phe-sai-gon", "setup-quan-ca-phe", "thue-may-pha-ca-phe",
    ]);
    const existingFactTexts = new Set(nonCampaign.slice(0, 3).flatMap((item: any) => item.facts.map((fact: any) => `${fact.text}|${fact.source}|${fact.asOf}`)));
    const existingRelated = new Set(campaignBriefs.concat(nonCampaign.slice(0, 3)).flatMap((item: any) => item.related_links || []));
    const newBriefs = nonCampaign.slice(3);
    expect(newBriefs).toHaveLength(10);
    expect(new Set(newBriefs.map((item: any) => item.id)).size).toBe(10);
    expect(new Set(newBriefs.map((item: any) => item.base_slug)).size).toBe(10);
    expect(new Set(newBriefs.map((item: any) => item.keyword_primary)).size).toBe(10);
    for (const item of newBriefs) {
      expect(item.campaign_id).toBeUndefined();
      expect(item.action).toBe("create");
      expect(item.facts.length).toBeGreaterThanOrEqual(3);
      for (const fact of item.facts) {
        expect(fact.id).toBeTruthy();
        expect(fact.text.length).toBeGreaterThan(10);
        expect(fact.source).toMatch(/^https:\/\/www\.epicroastery\.coffee\//);
        expect(fact.asOf).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(existingFactTexts.has(`${fact.text}|${fact.source}|${fact.asOf}`)).toBe(true);
      }
      expect(item.assets.length).toBeGreaterThan(0);
      for (const asset of item.assets) {
        expect(asset.approved).toBe(true);
        expect(asset.url).toMatch(/^\/assets\/.+/);
        for (const locale of locales) expect(String(asset.alt_i18n?.[locale] || "").length).toBeGreaterThan(5);
      }
      expect(item.related_links).toHaveLength(4);
      expect(new Set(item.related_links).size).toBe(4);
      for (const slug of item.related_links) {
        expect(slug).not.toBe(item.base_slug);
        expect(existingRelated.has(slug)).toBe(true);
      }
      expect(item.market_context?.source).toContain("USDA Foreign Agricultural Service");
      expect(item.market_context?.source).toContain("VM2026-0016");
      expect(item.market_context?.source).toContain("20 May 2026");
      for (const locale of locales) {
        expect(item.cta_path_i18n?.[locale]).toBe(`/${locale}/wholesale`);
        expect(String(item.cta_label_i18n?.[locale] || "").length).toBeGreaterThan(5);
      }
    }

    const combinedGsc = { json: { gsc: { current: completeWindow("2026-11-21", "2026-12-18", []), previous: completeWindow("2026-10-24", "2026-11-20", []) } } };
    const usedInventory = {
      json: {
        inventory: {
          items: nonCampaign.slice(0, 3).map((item: any) => ({
            status: "publish", base_slug: item.base_slug, intent_key: item.keyword_primary,
          })),
        },
      },
    };
    const campaignCandidates = campaignBriefs.slice(0, 2).map((item: any, index: number) => ({
      id: `cand-campaign-${index}`, status: "published", base_slug: item.base_slug,
      intent_key: item.keyword_primary, campaign_id: "jan-2027-machine-rental",
    }));
    const state = {
      ...baseState,
      candidates: campaignCandidates,
      campaign_weekly: {
        timezone: "Asia/Ho_Chi_Minh",
        week_starts_on: "monday",
        weeks: [{
          week_start: "2026-12-21", week_end: "2026-12-27",
          campaigns: { "jan-2027-machine-rental": { campaign_id: "jan-2027-machine-rental", published_count: 2 } },
        }],
      },
    };
    const selected = runCode(tuesday, "Select source-backed brief", [combinedGsc.json], {
      refs: {
        "Check blockers & plan inventory": [{ blocked: false, state }],
        "Accumulate inventory pages": [usedInventory.json],
      },
      now: new Date("2026-12-26T00:00:00Z"),
    })[0];
    expect(selected.brief).toBeTruthy();
    expect(selected.brief.campaign_id).toBeUndefined();
    expect(selected.brief.base_slug).toBe(newBriefs[0].base_slug);
    expect(selected.campaign_context).toMatchObject({
      campaign_id: "jan-2027-machine-rental",
      eligible: false,
      weekly: {
        published_count: 2, target_min: 2, target_max: 3,
        defer_reason: "weekly_pacing_preserves_backlog_through_campaign_end",
      },
    });
  });

  it("submits sitemap to Google Search Console after publish and runs daily 09:20 GSC sitemap + URL inspection (capped at 10 URLs)", () => {
    const submitPost = thursday.nodes.find((n: any) => n.name === "Submit sitemap to Search Console");
    const dailyTrigger = thursday.nodes.find((n: any) => n.name === "Schedule Daily 09:20 GSC Sitemap & Inspect");
    const inspectNode = thursday.nodes.find((n: any) => n.name === "Inspect URL in Search Console");
    expect(submitPost?.parameters?.method).toBe("PUT");
    expect(submitPost?.parameters?.url).toContain("sc-domain%3Aepicroastery.coffee/sitemaps/");
    expect(submitPost?.parameters?.options?.response?.response?.neverError).toBe(true);
    expect(dailyTrigger?.parameters?.rule?.interval?.[0]?.expression).toBe("20 9 * * *");
    expect(inspectNode?.parameters?.method).toBe("POST");
    expect(inspectNode?.parameters?.url).toBe("https://searchconsole.googleapis.com/v1/urlInspection/index:inspect");

    const okSync = runCode(thursday, "Parse GSC sitemap sync", [{
      statusCode: 200,
      body: { sitemap: [{ path: "https://www.epicroastery.coffee/sitemap.xml", lastSubmitted: "2026-12-26T14:30:00Z", lastDownloaded: "2026-12-26T14:31:00Z", warnings: "0", errors: "0", contents: [{ type: "web", submitted: "420", indexed: "380" }] }] },
    }], {
      refs: { "Submit sitemap to Search Console": [{ statusCode: 204, body: {} }] },
    })[0];
    expect(okSync.ok).toBe(true);
    expect(okSync.submit.outcome).toBe("submitted");
    expect(okSync.gsc_sitemap).toMatchObject({ submitted_urls: 420, indexed_urls: 380, errors: 0 });

    const scopeBlocked = runCode(thursday, "Parse GSC sitemap sync", [{
      statusCode: 200,
      body: { sitemap: [{ path: "https://www.epicroastery.coffee/sitemap.xml", lastSubmitted: "2026-12-26T14:30:00Z" }] },
    }], {
      refs: { "Submit sitemap to Search Console": [{ statusCode: 403, body: { error: { code: 403, message: "Request had insufficient authentication scopes." } } }] },
    })[0];
    expect(scopeBlocked.ok).toBe(false);
    expect(scopeBlocked.submit.outcome).toBe("scope_upgrade_required");

    const twelvePosts = Array.from({ length: 12 }, (_, idx) => ({
      locale: locales[idx % locales.length],
      wordpress_slug: idx === 0 ? "test-slug" : `test-slug-${locales[idx % locales.length]}`,
    }));
    const prepared = runCode(thursday, "Prepare GSC inspect URLs", [{
      state: { receipts: [{ status: "published", candidate_id: "c1", completed_at: "2026-12-26T02:00:00Z", posts: twelvePosts }] },
      now: "2026-12-26T02:20:00Z",
    }]);
    expect(prepared).toHaveLength(10);
    expect(prepared[0].inspect_body).toMatchObject({
      inspectionUrl: "https://www.epicroastery.coffee/vi/news/test-slug",
      siteUrl: "sc-domain:epicroastery.coffee",
    });

    const report = runCode(thursday, "Report GSC sitemap & index sync", [
      { statusCode: 200, body: { inspectionResult: { indexStatusResult: { verdict: "PASS", coverageState: "Submitted and indexed", indexingState: "INDEXING_ALLOWED", lastCrawlTime: "2026-12-26T10:00:00Z", googleCanonical: "https://www.epicroastery.coffee/vi/news/test-slug", sitemap: ["https://www.epicroastery.coffee/sitemap.xml"] } } } },
      { statusCode: 200, body: { inspectionResult: { indexStatusResult: { verdict: "NEUTRAL", coverageState: "Discovered - currently not indexed" } } } },
    ], {
      refs: {
        "Prepare GSC inspect URLs": prepared.slice(0, 2),
        "Parse GSC sitemap sync (daily)": [okSync],
      },
    })[0];
    expect(report.status).toBe("gsc_sync_completed");
    expect(report.inspected_count).toBe(2);
    expect(report.indexed_count).toBe(1);
    expect(report.pending_or_neutral_count).toBe(1);
  });
});
