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
const brief = {
  keyword_primary: "bao quan ca phe",
  base_slug: "bao-quan-ca-phe",
  category: "roastery-update",
  facts,
  assets: [{ id: "a1", url: "/assets/hero-latte.jpg", approved: true }],
};

function completeWindow(start: string, end: string, rows: any[]) {
  return { start_date: start, end_date: end, rows };
}

function validDrafts() {
  const drafts: Record<string, any> = {};
  for (const locale of ["vi", "en", "ru", "hi", "zh", "ko", "ja"]) {
    drafts[locale] = {
      title: `EPIC coffee guide ${locale}`,
      excerpt: `A useful excerpt about storing roasted coffee beans in ${locale}.`,
      content_html: `<p>${"EPIC Coffee Roaster roasts small batches weekly and stores coffee carefully. ".repeat(4)}</p>`,
      sourceIds: ["f1", "f2"],
      assetIds: ["a1"],
      slug: locale === "vi" ? "bao-quan-ca-phe" : `bao-quan-ca-phe-${locale}`,
    };
  }
  return drafts;
}

function validEvaluations(passed = true) {
  return Object.fromEntries(["vi", "en", "ru", "hi", "zh", "ko", "ja"].map((locale) => [locale, { passed, score: 9, issues: [] }]));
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
    expect(tuesdayCron).toEqual(["0 9 * * 2"]);
    const thursdayCron = thursday.nodes.filter((n) => n.type === "n8n-nodes-base.scheduleTrigger").map((n) => n.parameters.rule.interval[0].expression);
    expect(thursdayCron).toEqual(["0 9 * * 4", "15 9 * * 4", "30 10 * * 4", "0 9 * * *"]);
    const rawTuesday = JSON.stringify(tuesday);
    for (const ability of ["get-state", "inventory-journal", "claim", "freeze-brief", "save-draft", "validate-drafts"]) {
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
    const incomplete = runCode(tuesday, "Evaluate Tuesday opportunity", [{
      ...baseInput,
      gsc: {
        current: completeWindow("2026-11-21", "2026-12-18", []),
        previous: completeWindow("2026-10-23", "2026-11-19", []),
      },
    }])[0];
    expect(incomplete).toMatchObject({ selected: false, code: "incomplete_search_console_windows" });
    const futureWindow = runCode(tuesday, "Evaluate Tuesday opportunity", [{
      ...baseInput,
      gsc: {
        current: completeWindow("2026-12-02", "2026-12-29", []),
        previous: completeWindow("2026-11-04", "2026-12-01", []),
      },
    }])[0];
    expect(futureWindow.code).toBe("incomplete_search_console_windows");
    const gapWindow = runCode(tuesday, "Evaluate Tuesday opportunity", [{
      ...baseInput,
      gsc: {
        current: completeWindow("2026-11-21", "2026-12-18", []),
        previous: completeWindow("2026-10-22", "2026-11-18", []),
      },
    }])[0];
    expect(gapWindow.code).toBe("incomplete_search_console_windows");

    const missingEvidence = runCode(tuesday, "Evaluate Tuesday opportunity", [{ ...baseInput, brief: { ...brief, facts: [] } }])[0];
    expect(missingEvidence).toMatchObject({ selected: false, code: "missing_evidence" });
    const unapprovedAsset = runCode(tuesday, "Evaluate Tuesday opportunity", [{ ...baseInput, brief: { ...brief, assets: [{ id: "a1", url: "/x.jpg", approved: false }] } }])[0];
    expect(unapprovedAsset).toMatchObject({ selected: false, code: "unapproved_asset" });
    const duplicateIntent = runCode(tuesday, "Evaluate Tuesday opportunity", [{
      ...baseInput,
      inventory: { items: [{ status: "publish", base_slug: "bao-quan-ca-phe", intent_key: "bao-quan-ca-phe", destination_url: "https://www.epicroastery.coffee/vi/news/bao-quan-ca-phe" }] },
    }])[0];
    expect(duplicateIntent).toMatchObject({ selected: false, code: "duplicate_intent" });
    const rollingLimit = runCode(tuesday, "Evaluate Tuesday opportunity", [{
      ...baseInput,
      state: {
        ...baseState,
        candidates: [
          { id: "c1", status: "drafted", createdAt: "2026-12-15T02:00:00Z", base_slug: "other-1", intent_key: "other-1" },
          { id: "c2", status: "validated", createdAt: "2026-12-16T02:00:00Z", base_slug: "other-2", intent_key: "other-2" },
        ],
      },
    }])[0];
    expect(rollingLimit).toMatchObject({ selected: false, code: "rolling_seven_day_limit" });

    const refresh = runCode(tuesday, "Evaluate Tuesday opportunity", [{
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

    const create = runCode(tuesday, "Evaluate Tuesday opportunity", [{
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

    const evaluated = runCode(tuesday, "Evaluate Tuesday opportunity", [prepared])[0];
    expect(evaluated).toMatchObject({
      selected: true,
      action: "create",
      base_slug: briefCatalog.briefs[0].base_slug,
    });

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
    expect(runCode(tuesday, "Evaluate Tuesday opportunity", [noBriefPrepared])[0]).toMatchObject({
      selected: false,
      code: "missing_evidence",
    });

    const unmatchedDrop = runCode(tuesday, "Evaluate Tuesday opportunity", [{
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
  });

  it("selects the exact eligible Tuesday set within 72 hours and holds incomplete or edited sets", () => {
    const locales = ["vi", "en", "ru", "hi", "zh", "ko", "ja"].map((locale) => ({
      locale, validated: true, status: "validated", content_hash: "a".repeat(64), slug: locale === "vi" ? "bao-quan-ca-phe" : `bao-quan-ca-phe-${locale}`,
    }));
    const candidate = {
      id: "cand-tue", base_slug: "bao-quan-ca-phe", baseSlug: "bao-quan-ca-phe", intent_key: "bao-quan", status: "validated",
      brief_hash: "b".repeat(64), briefHash: "b".repeat(64), created_at: "2026-12-15T02:00:00Z", action: "create", locales,
    };
    const state = {
      ...baseState,
      candidates: [candidate],
      receipts: [],
    };
    const selected = runCode(thursday, "Select eligible Tuesday set", [{ state, now: "2026-12-17T02:00:00Z" }])[0];
    expect(selected).toMatchObject({ selected: true, publication_key: "seo-bao-quan-ca-phe-20261215" });
    expect(selected.publish_parameters.expected_brief_hash).toBe("b".repeat(64));

    const paused = runCode(thursday, "Select eligible Tuesday set", [{ state: { ...state, controls: { paused: true } }, now: "2026-12-17T02:00:00Z" }])[0];
    expect(paused.code).toBe("pipeline_paused");
    const held = runCode(thursday, "Select eligible Tuesday set", [{ state: { ...state, controls: { hold: true, reason: "x" } }, now: "2026-12-17T02:00:00Z" }])[0];
    expect(held.code).toBe("pipeline_held");
    const missingPublishKey = runCode(thursday, "Select eligible Tuesday set", [{ state: { ...state, credentials: { publish_configured: false } }, now: "2026-12-17T02:00:00Z" }])[0];
    expect(missingPublishKey.code).toBe("seo_publish_credential_unconfigured");
    const uncertainReceipt = runCode(thursday, "Select eligible Tuesday set", [{ state: { ...state, receipts: [{ status: "uncertain", candidate_id: "cand-tue" }] }, now: "2026-12-17T02:00:00Z" }])[0];
    expect(uncertainReceipt.code).toBe("publication_receipt_needs_reconcile");

    const incomplete = { ...candidate, locales: locales.slice(0, 6).map((l) => ({ ...l })) };
    expect(runCode(thursday, "Select eligible Tuesday set", [{ state: { ...state, candidates: [incomplete] }, now: "2026-12-17T02:00:00Z" }])[0].code).toBe("no_eligible_set");
    const edited = { ...candidate, locales: locales.map((l) => l.locale === "en" ? { ...l, validated: false } : l) };
    expect(runCode(thursday, "Select eligible Tuesday set", [{ state: { ...state, candidates: [edited] }, now: "2026-12-17T02:00:00Z" }])[0].code).toBe("no_eligible_set");
    const changedStatus = { ...candidate, status: "held" };
    expect(runCode(thursday, "Select eligible Tuesday set", [{ state: { ...state, candidates: [changedStatus] }, now: "2026-12-17T02:00:00Z" }])[0].code).toBe("no_eligible_set");
    const late = runCode(thursday, "Select eligible Tuesday set", [{ state, now: "2026-12-18T03:00:00Z" }])[0];
    expect(late.code).toBe("no_eligible_set");
    expect(late.reasons[0].code).toBe("outside_72h_window");
    const notTuesday = { ...candidate, created_at: "2026-12-16T02:00:00Z" };
    expect(runCode(thursday, "Select eligible Tuesday set", [{ state: { ...state, candidates: [notTuesday] }, now: "2026-12-17T02:00:00Z" }])[0].reasons[0].code).toBe("not_tuesday_0900_set");
    const alreadyPublished = runCode(thursday, "Select eligible Tuesday set", [{ state: { ...state, receipts: [{ status: "published", candidate_id: "cand-tue" }] }, now: "2026-12-17T02:00:00Z" }])[0];
    expect(alreadyPublished.code).toBe("no_eligible_set");
    const duplicateSets = runCode(thursday, "Select eligible Tuesday set", [{ state: { ...state, candidates: [candidate, { ...candidate, id: "cand-2" }] }, now: "2026-12-17T02:00:00Z" }])[0];
    expect(duplicateSets.code).toBe("multiple_eligible_sets");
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
});
