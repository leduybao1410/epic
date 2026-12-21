// Deterministic generator for the versioned, inactive EPIC SEO n8n workflows.
// Run: node integrations/n8n/seo/v1/generate-workflows.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  ACCUMULATE_INVENTORY_CODE,
  AI_PLACEHOLDER_CREDENTIAL,
  CHECK_BLOCKERS_CODE,
  EVALUATE_OPPORTUNITY_CODE,
  EVALUATE_PUBLIC_VERIFY_CODE,
  GSC_PLACEHOLDER_CREDENTIAL,
  MCP_DRAFT_PLACEHOLDER_CREDENTIAL,
  MCP_PUBLISH_PLACEHOLDER_CREDENTIAL,
  MCP_URL,
  PARSE_MEDIA_IMPORT_CODE,
  PREPARE_OPPORTUNITY_INPUT_CODE,
  RENDER_LOCALIZED_MEDIA_CODE,
  SELECT_PUBLISH_SET_CODE,
  SELECT_REVIEWS_CODE,
  SELECT_SOURCE_BACKED_BRIEF_CODE,
  VALIDATE_SEVEN_LOCALES_CODE,
} from "./code/nodes.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const BRIEF_CATALOG = JSON.parse(readFileSync(join(here, "briefs.json"), "utf8"));
const APPROVED_BRIEF_CATALOG = JSON.stringify({
  version: BRIEF_CATALOG.version,
  approved_at: BRIEF_CATALOG.approved_at,
  campaigns: BRIEF_CATALOG.campaigns || [],
  briefs: BRIEF_CATALOG.briefs,
});
const SELECT_SOURCE_BACKED_BRIEF_WITH_CATALOG_CODE = SELECT_SOURCE_BACKED_BRIEF_CODE.replace(
  "__APPROVED_BRIEF_CATALOG__",
  APPROVED_BRIEF_CATALOG,
);
let idCounter = 0;
const id = () => `seo-v1-${String(++idCounter).padStart(4, "0")}`;

function codeNode(name, jsCode, position, onError = "stopWorkflow") {
  return {
    parameters: { jsCode },
    id: id(),
    name,
    type: "n8n-nodes-base.code",
    typeVersion: 2,
    position,
    onError,
  };
}

function scheduleNode(name, cron, position) {
  return {
    parameters: { rule: { interval: [{ field: "cronExpression", expression: cron }] } },
    id: id(),
    name,
    type: "n8n-nodes-base.scheduleTrigger",
    typeVersion: 1.2,
    position,
  };
}

function ifNode(name, leftExpression, position) {
  return {
    parameters: {
      conditions: {
        options: { caseSensitive: true, leftValue: "", typeValidation: "strict", version: 2 },
        conditions: [{
          id: id(),
          leftValue: leftExpression,
          rightValue: "",
          operator: { type: "boolean", operation: "true", singleValue: true },
        }],
        combinator: "and",
      },
      options: {},
    },
    id: id(),
    name,
    type: "n8n-nodes-base.if",
    typeVersion: 2.2,
    position,
  };
}

function mcpNode(name, ability, parametersExpression, position) {
  const args = parametersExpression === null
    ? `{ ability_name: "${ability}", parameters: {} }`
    : `{ ability_name: "${ability}", parameters: ${parametersExpression} }`;
  const body = `={{ JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "mcp-adapter-execute-ability", arguments: ${args} } }) }}`;
  return {
    parameters: {
      method: "POST",
      url: MCP_URL,
      authentication: "genericCredentialType",
      genericAuthType: "httpCustomAuth",
      sendHeaders: true,
      headerParameters: { parameters: [{ name: "Accept", value: "application/json" }, { name: "Content-Type", value: "application/json" }] },
      sendBody: true,
      contentType: "raw",
      rawContentType: "application/json",
      body,
      options: { timeout: 20000, response: { response: { neverError: true } } },
    },
    credentials: ["epic-seo/publish", "epic-seo/reconcile-publication"].includes(ability)
      ? MCP_PUBLISH_PLACEHOLDER_CREDENTIAL
      : MCP_DRAFT_PLACEHOLDER_CREDENTIAL,
    id: id(),
    name,
    type: "n8n-nodes-base.httpRequest",
    typeVersion: 4.2,
    position,
    retryOnFail: false,
  };
}

function aiNode(name, position) {
  return {
    parameters: {
      method: "POST",
      url: "https://api.deepseek.com/chat/completions",
      authentication: "predefinedCredentialType",
      nodeCredentialType: "deepSeekApi",
      sendHeaders: true,
      headerParameters: { parameters: [{ name: "Content-Type", value: "application/json" }] },
      sendBody: true,
      contentType: "raw",
      rawContentType: "application/json",
      body: `={{ JSON.stringify({ model: $json.model || "deepseek-chat", messages: $json.messages, temperature: $json.temperature ?? 0.2, max_tokens: $json.max_tokens || 8000, response_format: { type: "json_object" } }) }}`,
      options: { timeout: 120000, response: { response: { neverError: true } } },
    },
    credentials: AI_PLACEHOLDER_CREDENTIAL,
    id: id(),
    name,
    type: "n8n-nodes-base.httpRequest",
    typeVersion: 4.2,
    position,
    retryOnFail: false,
  };
}

function gscNode(name, bodyExpression, position) {
  return {
    parameters: {
      method: "POST",
      url: "https://www.googleapis.com/webmasters/v3/sites/sc-domain%3Aepicroastery.coffee/searchAnalytics/query",
      authentication: "predefinedCredentialType",
      nodeCredentialType: "googleOAuth2Api",
      sendHeaders: true,
      headerParameters: { parameters: [{ name: "Content-Type", value: "application/json" }] },
      sendBody: true,
      contentType: "raw",
      rawContentType: "application/json",
      body: bodyExpression,
      options: { timeout: 30000, response: { response: { neverError: true } } },
    },
    credentials: GSC_PLACEHOLDER_CREDENTIAL,
    id: id(),
    name,
    type: "n8n-nodes-base.httpRequest",
    typeVersion: 4.2,
    position,
    retryOnFail: false,
  };
}

function publicGetNode(name, urlExpression, position) {
  return {
    parameters: {
      method: "GET",
      url: urlExpression,
      sendHeaders: true,
      headerParameters: { parameters: [{ name: "Accept", value: "text/html,application/xml,application/json" }] },
      options: { timeout: 20000, response: { response: { neverError: true } } },
    },
    id: id(),
    name,
    type: "n8n-nodes-base.httpRequest",
    typeVersion: 4.2,
    position,
    retryOnFail: false,
  };
}

function connect(connections, from, to, outputIndex = 0) {
  if (!connections[from]) connections[from] = { main: [] };
  const main = connections[from].main;
  while (main.length <= outputIndex) main.push([]);
  main[outputIndex].push({ node: to, type: "main", index: 0 });
}

const NO_OP_CODE = `return $input.all();`;
const REPORT_CODE = `const item = $input.first()?.json ?? {}; return [{ json: { status: item.blocked || item.selected === false ? "blocked_or_skipped" : "completed", detail: item } }];`;

const PARSE_GSC_WINDOWS_CODE = String.raw`
const all = $input.all();
const current = all[0]?.json || {};
const previous = all[1]?.json || {};
return [{ json: { gsc: { current: current.rows ? current : (current.result || current), previous: previous.rows ? previous : (previous.result || previous) } } }];
`;

const PREPARE_VI_GENERATION_CODE = String.raw`
const selected = $("Evaluate daily opportunity").first().json;
if (!selected || selected.selected !== true) return [{ json: { skip: true, code: selected?.code || "no_selection" } }];
const brief = selected.brief || {};
const facts = (selected.evidence || []).map((f) => ({ id: f.id, text: f.text, source: f.source, asOf: f.asOf || "" }));
const ctaHref = (brief.cta_path_i18n && brief.cta_path_i18n.vi) || "";
const ctaLabel = (brief.cta_label_i18n && brief.cta_label_i18n.vi) || "";
const related = Array.isArray(brief.related_links) ? brief.related_links : [];
const market = brief.market_context || {};
const campaignNote = brief.campaign_id ? "This is a verified campaign brief: use only the approved campaign rental/purchase prices, deposit, contract term and warranty wording in facts. Never infer refundability, free installation, machine model/SKU, stock, delivery timing or warranty on rentals." : "";
const system = [
  "You are an EPIC Coffee Roaster journal writer. Write in Vietnamese only.",
  campaignNote,
  "Use ONLY the approved facts, market_context and approved photo assets in the brief. Never invent prices, wholesale terms, certifications, client counts, statistics, competitor claims or URLs. Wholesale pricing is quote-only.",
  "Answer one concrete reader decision or problem. Every paragraph must add practical value; no generic filler, repetition or sales fluff.",
  "Required structure: an opening paragraph naming the reader and decision; at least 4 H2 sections including \"Góc nhìn thị trường\", \"Vì sao chọn EPIC\" and \"Đọc tiếp trong hành trình\"; at least one numbered or bulleted list of concrete steps or criteria with at least 4 items; at least one comparison table, checklist or worked example with explicit assumptions; at least 2 contextual internal links using class=\"journey-link\" to approved related slugs; exactly one visible localized CTA button using this exact HTML: <div class=\"wp-block-buttons\"><div class=\"wp-block-button\"><a class=\"wp-block-button__link\" href=\"" + ctaHref + "\">" + ctaLabel + "</a></div></div>",
  "In Góc nhìn thị trường, cite the named source and year from market_context (USDA Foreign Agricultural Service, VM2026-0016, 20 May 2026) and keep it about the market, not EPIC. Do not invent any other statistic.",
  "Internal links must use href \"/vi/news/{slug}\" with slugs from approved_related_slugs only, never the own slug; anchor text should describe the linked reading naturally in Vietnamese. Do not add external URLs.",
  "Return JSON object with keys: title, excerpt, content_html, sourceIds, assetIds. content_html must be substantive, useful and at least 800 words with concrete steps/criteria/example; use only <p>, <h2>, <h3>, <ul>, <ol>, <li>, <strong>, <em>, <table>, <thead>, <tbody>, <tr>, <th>, <td> and the approved internal <a> links and CTA button. Do not include <img>, <figure>, Markdown images or external image URLs; select approved assetIds and the workflow will render localized figures.",
].join("\\n");
return [{ json: { model: "deepseek-chat", max_tokens: 8000, messages: [ { role: "system", content: system }, { role: "user", content: JSON.stringify({ brief, facts, market_context: market, cta_href: ctaHref, cta_label: ctaLabel, approved_related_slugs: related, base_slug: selected.base_slug, locale: "vi", action: selected.action }) } ] } }];
`;

const PREPARE_VI_EVALUATION_CODE = String.raw`
const generated = $input.first().json;
const selected = $("Evaluate daily opportunity").first().json;
const brief = selected.brief || {};
const ctaHref = (brief.cta_path_i18n && brief.cta_path_i18n.vi) || "";
const ctaLabel = (brief.cta_label_i18n && brief.cta_label_i18n.vi) || "";
const related = Array.isArray(brief.related_links) ? brief.related_links : [];
const system = [
  "You are an independent strict Vietnamese editorial judge for EPIC Coffee Roaster journal drafts. You did not write the draft. Do not rewrite it.",
  "Judge factual fidelity against brief facts and market_context only. Reject any invented price, wholesale term, certification, client count, statistic, competitor claim or URL.",
  "Judge reader value: the draft must name the reader decision and provide concrete steps, criteria/checklist, a comparison table or worked example, and a sourced market section. Reject shallow summary copy, generic filler or repeating the same point.",
  "Judge structure/CTA: at least 4 H2 sections including market context, why EPIC and continue reading; at least one list with 4+ items; at least 2 contextual internal links to approved related slugs; exactly one visible localized CTA button with href \"" + ctaHref + "\" and accessible label \"" + ctaLabel + "\"; no arbitrary media/external image markup.",
  "Return JSON object with keys: passed (boolean), issues (string array), score (0-100), checks: {facts:boolean, reader_value:boolean, structure:boolean, cta:boolean, claims_or_prices:boolean}. claims_or_prices must be false when no unsupported claim/price/term was found; set passed true only when facts, reader_value, structure and cta are all true and claims_or_prices is false and there are no serious issues.",
].join("\\n");
return [{ json: { model: "deepseek-chat", max_tokens: 1200, temperature: 0, messages: [ { role: "system", content: system }, { role: "user", content: JSON.stringify({ draft: generated, brief, approved_related_slugs: related, locale: "vi" }) } ] } }];
`;

const PREPARE_TRANSLATION_CODE = String.raw`
const evaluation = $input.first().json;
const generated = $("Generate Vietnamese draft").first().json;
const selected = $("Evaluate daily opportunity").first().json;
const brief = selected.brief || {};
const targets = ["en", "ru", "hi", "zh", "ko", "ja"];
const ctaMap = brief.cta_path_i18n || {};
const labelMap = brief.cta_label_i18n || {};
const related = Array.isArray(brief.related_links) ? brief.related_links : [];
const market = brief.market_context || {};
const campaignNote = brief.campaign_id ? "Keep all approved campaign prices, deposit, contract term, validity and warranty wording exact; do not add inferred conditions." : "";
const system = [
  "Translate and culturally adapt the Vietnamese EPIC journal draft into en, ru, hi, zh, ko and ja. Write each locale as a natural local editor, not a literal word-for-word translation.",
  campaignNote,
  "Keep every approved fact and sourceIds/assetIds; keep the same substantive structure (headings, paragraphs, lists, comparison table or example). Do not add claims, prices, certifications, wholesale terms, statistics, URLs or competitor comparisons. Keep brand names, proper nouns, addresses and coffee terms accurate; translate market citation while keeping source name USDA and report code/year.",
  "Localize every internal article link to /{locale}/news/{base_slug} using only approved_related_slugs; never use locale-suffixed slugs like -en/-ja and never link the own slug. Keep class=\"journey-link\" on contextual links.",
  "Each locale must contain exactly one visible localized CTA button using its exact cta_path_i18n and cta_label_i18n with WP block markup: <div class=\"wp-block-buttons\"><div class=\"wp-block-button\"><a class=\"wp-block-button__link\" href=\"PATH\">LABEL</a></div></div>. Use the locale's exact label; do not translate it differently or use a generic label.",
  "Do not include <img>, <figure>, Markdown images, external image URLs or invented links. Use only <p>, <h2>, <h3>, <ul>, <ol>, <li>, <strong>, <em>, <table>, <thead>, <tbody>, <tr>, <th>, <td> and approved <a> links/CTA.",
  "Return JSON object keyed by locale, each value {title, excerpt, content_html, sourceIds, assetIds}. content_html must be substantive and at least as complete as the Vietnamese source.",
].join("\\n");
return [{ json: { model: "deepseek-chat", max_tokens: 16000, messages: [ { role: "system", content: system }, { role: "user", content: JSON.stringify({ sourceLocale: "vi", targets, viDraft: generated, viEvaluation: evaluation, brief, market_context: market, cta_path_i18n: ctaMap, cta_label_i18n: labelMap, approved_related_slugs: related, base_slug: selected.base_slug }) } ] } }];
`;

const PREPARE_LOCALE_EVALUATION_CODE = String.raw`
const translations = $input.first().json;
const selected = $("Evaluate daily opportunity").first().json;
const viDraft = $("Generate Vietnamese draft").first().json;
const brief = selected.brief || {};
const ctaMap = brief.cta_path_i18n || {};
const labelMap = brief.cta_label_i18n || {};
const related = Array.isArray(brief.related_links) ? brief.related_links : [];
const system = [
  "You are an independent multilingual EPIC journal editor. Evaluate each locale separately for: fact fidelity to brief facts/market_context only (no invented prices, wholesale terms, certifications, statistics or URLs), natural language quality, substantive reader value (concrete steps, criteria/checklist, comparison/example; reject shallow or generic copy), preserved structure, localized internal links using /{locale}/news/{base_slug} with approved related slugs only, and the exact localized CTA button href/label from cta_path_i18n/cta_label_i18n.",
  "Do not reward long filler; reject shallow copy or missing CTA. Check sourceIds and no arbitrary image markup.",
  "Return JSON object keyed by locale, each value {passed:boolean, issues:string[], score:number, checks:{facts:boolean, reader_value:boolean, structure:boolean, cta:boolean, claims_or_prices:boolean}} where claims_or_prices is false when no unsupported claim/price/term is found and passed is true only if all required checks pass.",
].join("\\n");
return [{ json: { model: "deepseek-chat", max_tokens: 4000, temperature: 0, messages: [ { role: "system", content: system }, { role: "user", content: JSON.stringify({ targets: ["vi","en","ru","hi","zh","ko","ja"], viDraft, translations, brief, market_context: brief.market_context || {}, cta_path_i18n: ctaMap, cta_label_i18n: labelMap, approved_related_slugs: related, base_slug: selected.base_slug }) } ] } }];
`;

const PREPARE_VALIDATION_INPUT_CODE = String.raw`
const evaluation = $input.first().json;
const viDraft = $("Generate Vietnamese draft").first().json;
const translations = $("Translate & adapt six locales").first().json;
const selected = $("Evaluate daily opportunity").first().json;
function parseJsonContent(payload) {
  if (payload && payload.content_json && typeof payload.content_json === "object") return payload.content_json;
  const raw = payload && (payload.choices?.[0]?.message?.content ?? payload.output ?? payload.text);
  if (typeof raw !== "string") return typeof payload === "object" && payload ? payload : {};
  try { return JSON.parse(raw); } catch { const m = raw.match(/\{[\s\S]*\}/); return m ? JSON.parse(m[0]) : {}; }
}
const vi = parseJsonContent(viDraft);
const translated = parseJsonContent(translations);
const evaluations = parseJsonContent(evaluation);
const drafts = { vi, ...(translated && typeof translated === "object" ? translated : {}) };
return [{ json: { brief: selected.brief, base_slug: selected.base_slug, drafts, evaluations: evaluations.evaluations || evaluations, correctionPass: selected.correction_passes || 0, brief_hash: selected.brief_hash || "" } }];
`;

const PREPARE_CLAIM_CODE = String.raw`
const selected = $input.first().json;
if (!selected.selected) return [{ json: { skip: true, code: selected.code || "no_selection" } }];
const now = $now && typeof $now.toJSDate === "function" ? $now.toJSDate() : ($now instanceof Date ? $now : new Date());
const vnToday = new Date(now.getTime() + 7 * 3600000).toISOString().slice(0, 10);
const manifestDate = selected.manifest_date || selected.manifestDate || vnToday;
const idempotencyKey = "seo-claim-" + selected.base_slug + "-" + manifestDate;
return [{ json: { ...selected, idempotency_key: idempotencyKey } }];
`;

const PREPARE_FREEZE_CODE = String.raw`
const claimed = $("Claim candidate").first().json;
function parseEnvelope(value) {
  if (!value || typeof value !== "object") return { ok: false, code: "empty_mcp_response" };
  if (value.error) return { ok: false, code: value.error.message || "jsonrpc_error" };
  const text = value.result && value.result.content && value.result.content[0] && value.result.content[0].text;
  if (typeof text !== "string") return { ok: false, code: "invalid_mcp_envelope" };
  const payload = JSON.parse(text);
  if (value.result.isError) return { ok: false, code: payload.code || "ability_error", payload };
  return { ok: true, payload };
}
const parsed = parseEnvelope(claimed);
if (!parsed.ok) return [{ json: { blocked: true, code: parsed.code, message: "Claim thất bại; dừng trước khi gọi AI." } }];
if (parsed.payload.claimed === false) return [{ json: { blocked: true, code: parsed.payload.code || "not_claimed", message: parsed.payload.message || "Không giành được claim." } }];
const selected = $("Evaluate daily opportunity").first().json;
const idem = selected.idempotency_key || $("Prepare claim").first().json.idempotency_key;
return [{ json: { candidate_id: parsed.payload.candidate_id, idempotency_key: idem, brief: selected.brief, base_slug: selected.base_slug, correction_passes: selected.correction_passes || 0, brief_hash: "" } }];
`;

const PARSE_FREEZE_CODE = String.raw`
const value = $input.first().json;
function parseEnvelope(v) {
  if (!v || typeof v !== "object") return { ok: false, code: "empty_mcp_response" };
  const text = v.result && v.result.content && v.result.content[0] && v.result.content[0].text;
  if (typeof text !== "string") return { ok: false, code: "invalid_mcp_envelope" };
  const payload = JSON.parse(text);
  if (v.result.isError) return { ok: false, code: payload.code || "ability_error", payload };
  return { ok: true, payload };
}
const parsed = parseEnvelope(value);
if (!parsed.ok) return [{ json: { blocked: true, code: parsed.code, message: "Chốt đề bài thất bại." } }];
const freeze = parsed.payload;
const frozen = $("Prepare freeze").first().json;
return [{ json: { ...frozen, brief_hash: freeze.brief_hash, brief_version: freeze.brief_version, frozen: true } }];
`;

const SPLIT_LOCALE_DRAFTS_CODE = String.raw`
const set = $input.first().json;
const idem = $("Prepare freeze").first().json.idempotency_key;
const briefHash = $("Parse freeze result").first().json.brief_hash;
if (!set.ok) return [{ json: { blocked: true, code: set.code, errors: set.errors || [] } }];
return set.drafts.map((draft) => ({ json: { idempotency_key: idem, expected_brief_hash: briefHash, ...draft } }));
`;

const SAVE_DRAFT_PARAMS = `{ idempotency_key: $json.idempotency_key, locale: $json.locale, title: $json.title, excerpt: $json.excerpt, content_html: $json.content_html, slug: $json.slug, expected_brief_hash: $json.expected_brief_hash }`;

const PARSE_VALIDATE_CODE = String.raw`
const value = $input.first().json;
function parseEnvelope(v) {
  if (!v || typeof v !== "object") return { ok: false, code: "empty_mcp_response" };
  const text = v.result && v.result.content && v.result.content[0] && v.result.content[0].text;
  if (typeof text !== "string") return { ok: false, code: "invalid_mcp_envelope" };
  const payload = JSON.parse(text);
  if (v.result.isError) return { ok: false, code: payload.code || "ability_error", payload };
  return { ok: true, payload };
}
const parsed = parseEnvelope(value);
const selected = $("Split locale drafts").first().json;
if (!parsed.ok) return [{ json: { ok: false, blocked: true, code: parsed.code, message: parsed.payload?.message || "Kiểm duyệt bộ 7 bản thất bại." } }];
return [{ json: { ok: true, ...parsed.payload } }];
`;

const PARSE_STATE_CODE = String.raw`
function parseEnvelope(v) {
  if (!v || typeof v !== "object") return { error: "empty_mcp_response" };
  if (v.error) return { error: v.error.message || "jsonrpc_error" };
  const text = v.result && v.result.content && v.result.content[0] && v.result.result && v.result.content[0].text || (v.result && v.result.content && v.result.content[0] && v.result.content[0].text);
  if (typeof text !== "string") return { error: "invalid_mcp_envelope" };
  const payload = JSON.parse(text);
  if (v.result.isError) return { error: payload.code || "ability_error", payload };
  return { payload };
}
const parsed = parseEnvelope($input.first().json);
const now = $now && typeof $now.toJSDate === "function" ? $now.toJSDate() : ($now instanceof Date ? $now : new Date());
if (parsed.error) return [{ json: { blocked: true, code: parsed.error, state: null, now: now.toISOString() } }];
return [{ json: { state: parsed.payload || {}, now: now.toISOString(), claim_idempotency_key: $json.claim_idempotency_key || "" } }];
`;

const PREPARE_PUBLISH_BODY_CODE = String.raw`
const chosen = $input.first().json;
if (!chosen.selected) return [{ json: { skip: true, code: chosen.code || "no_selection" } }];
return [{ json: { ...chosen, rpc_parameters: { idempotency_key: chosen.publish_parameters.idempotency_key, candidate_id: chosen.publish_parameters.candidate_id || (chosen.candidate && chosen.candidate.id) || "", publication_key: chosen.publish_parameters.publication_key, expected_brief_hash: chosen.publish_parameters.expected_brief_hash } } }];
`;

const PARSE_PUBLISH_CODE = String.raw`
const value = $input.first().json;
const chosen = $("Select eligible same-day manifest").first().json;
function parseEnvelope(v) {
  if (!v || typeof v !== "object") return { ok: false, code: "empty_mcp_response" };
  const text = v.result && v.result.content && v.result.content[0] && v.result.content[0].text;
  if (typeof text !== "string") return { ok: false, code: "invalid_mcp_envelope" };
  const payload = JSON.parse(text);
  if (v.result.isError) return { ok: false, code: payload.code || "ability_error", payload };
  return { ok: true, payload };
}
const parsed = parseEnvelope(value);
if (!parsed.ok) return [{ json: { ok: false, need_reconcile: true, code: parsed.code, message: parsed.payload?.message || "Xuất bản lỗi; đối soát phiếu.", publication_key: chosen.publication_key } }];
return [{ json: { ok: true, publication_key: chosen.publication_key, result: parsed.payload, posts: parsed.payload.posts || [] } }];
`;

const SPLIT_PUBLISHED_POSTS_CODE = String.raw`
const result = $input.first().json;
if (!result.ok) return [{ json: { skipped: true, code: result.code } }];
return (result.posts || []).map((post) => ({ json: { ...post, publication_key: result.publication_key } }));
`;

const PREPARE_VERIFY_REQUESTS_CODE = String.raw`
const input = $input.first().json;
const state = input.state || {};
const now = new Date(input.now || Date.now());
const vnToday = new Date(now.getTime() + 7 * 3600000).toISOString().slice(0, 10);
function vnDateOf(value) {
  const d = new Date(value || 0);
  if (Number.isNaN(d.getTime())) return "";
  return new Date(d.getTime() + 7 * 3600000).toISOString().slice(0, 10);
}
const receipts = Array.isArray(state.receipts) ? state.receipts.filter((r) => r.status === "published" && vnDateOf(r.completed_at || r.completedAt || r.updated_at || r.updatedAt || r.created_at || r.createdAt) === vnToday) : [];
const latest = receipts[0];
if (!latest) return [{ json: { skipped: true, code: "no_same_day_published_receipt" } }];
const posts = Array.isArray(latest.posts) ? latest.posts : [];
const detailed = Array.isArray(latest.response?.posts) ? latest.response.posts : [];
const candidate = (Array.isArray(state.candidates) ? state.candidates : []).find((c) => c && c.id === latest.candidate_id) || null;
const titleByLocale = {};
for (const localeEntry of Array.isArray(candidate?.locales) ? candidate.locales : []) {
  if (localeEntry && localeEntry.locale) titleByLocale[localeEntry.locale] = localeEntry.title || "";
}
const expected = posts.map((p) => {
  const detail = detailed.find((d) => d && d.locale === p.locale && (!p.post_id || d.post_id === p.post_id)) || {};
  const rawSlug = String(p.wordpress_slug || detail.wordpress_slug || "");
  const baseSlug = p.locale === "vi" ? rawSlug : rawSlug.replace(new RegExp("-" + p.locale + "$"), "");
  const url = p.storefront_url || detail.storefront_url || ("https://www.epicroastery.coffee/" + p.locale + "/news/" + baseSlug);
  return { locale: p.locale, url, title: p.title || detail.title || titleByLocale[p.locale] || "", post_id: p.post_id || detail.post_id };
});
const ctaPaths = candidate && candidate.cta_path_i18n && typeof candidate.cta_path_i18n === "object" ? candidate.cta_path_i18n : {};
const ctaRoutes = [];
for (const post of posts) {
  const path = String(ctaPaths[post.locale] || "");
  if (path.startsWith("/" + post.locale + "/")) {
    ctaRoutes.push({ locale: post.locale, url: "https://www.epicroastery.coffee" + path });
  }
}
const verification = {
  publishedAt: latest.completed_at || latest.updated_at,
  checkedAt: input.now || new Date().toISOString(),
  expected,
  ctaRoutes,
  ctaRequired: Boolean(candidate && candidate.campaign_id),
  expectedLocaleCount: posts.length,
  profile: input.profile || "initial",
};
const requests = [];
for (const item of expected) requests.push({ url: item.url, kind: "html", locale: item.locale, expected: item });
requests.push({ url: "https://www.epicroastery.coffee/sitemap.xml", kind: "sitemap", locale: "all", expected: null });
for (const route of ctaRoutes) requests.push({ url: route.url, kind: "cta", locale: route.locale, expected: null });
return requests.map((request) => ({ json: { ...request, verification } }));
`;



const PICK_LATEST_PUBLISHED_STATE_CODE = String.raw`
const input = $input.first().json;
return [{ json: { ...input, reviews: (input.state?.receipts || []).filter((r) => r.status === "published").map((r) => ({ candidateId: r.candidate_id, baseSlug: r.publication_key_hash?.slice(0, 12) || "", publishedAt: r.completed_at || r.updated_at, review_28_completed: false, review_56_completed: false })) } }];
`;

const MERGE_VERIFY_RESPONSES_CODE = String.raw`
const requests = $("Prepare verify requests").all().map((item) => item.json);
const responses = $input.all().map((item) => item.json);
return responses.map((response, index) => {
  const req = requests[index] || {};
  return { json: { url: req.url, kind: req.kind || "html", expected: req.expected || null, locale: req.locale || "vi", verification: req.verification || {}, statusCode: response.statusCode || response.status || 0, body: response.body || "" } };
});
`;
const MERGE_RECHECK_RESPONSES_CODE = MERGE_VERIFY_RESPONSES_CODE.replace('$("Prepare verify requests")', '$("Prepare 90m recheck requests")');

function buildTuesday() {
  const nodes = [];
  const connections = {};
  nodes.push(scheduleNode("Schedule Daily 07:00", "0 7 * * *", [-1600, 0]));
  nodes.push(codeNode("Prepare state request", `return [{ json: { rpc: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "mcp-adapter-execute-ability", arguments: { ability_name: "epic-seo/get-state", parameters: {} } } } } }];`, [-1400, 0]));
  nodes.push(mcpNode("Read pipeline state", "epic-seo/get-state", "{}", [-1200, 0]));
  // Use a direct static body for get-state by overriding (keeps node call preview aligned with ability contract).
  nodes[nodes.length - 1].parameters.body = `={{ JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "mcp-adapter-execute-ability", arguments: { ability_name: "epic-seo/get-state", parameters: {} } } }) }}`;
  nodes.push(codeNode("Check blockers & plan inventory", CHECK_BLOCKERS_CODE, [-1000, 0]));
  nodes.push(ifNode("Not blocked?", "={{ $json.blocked !== true }}", [-800, 0]));
  nodes.push(codeNode("Report blocked", REPORT_CODE, [-800, 180]));
  nodes.push(codeNode("Prepare inventory request", `return [{ json: { statuses: $json.statuses, page: $json.page, per_page: $json.per_page, state: $json.state } }];`, [-600, 0]));
  nodes.push(mcpNode("Fetch journal inventory", "epic-seo/inventory-journal", `{ statuses: $json.statuses, page: $json.page, per_page: $json.per_page }`, [-400, 0]));
  // Attach page metadata to the response before accumulating pages.
  nodes[nodes.length - 1].parameters.options.response.response.neverError = true;
  nodes.push(codeNode("Attach inventory page metadata", `const req = $("Prepare inventory request").first().json; const items = $input.all(); return items.map((item) => ({ json: { ...item.json, page: req.page, statuses: req.statuses, per_page: req.per_page } }));`, [-200, 0]));
  nodes.push(codeNode("Accumulate inventory pages", ACCUMULATE_INVENTORY_CODE, [0, 0]));
  nodes.push(ifNode("More inventory pages?", "={{ $json.hasMore === true }}", [200, 0]));
  nodes.push(codeNode("Next inventory page", `return [{ json: { statuses: $json.statuses, page: $json.nextPage, per_page: $json.per_page } }];`, [200, -180]));
  nodes.push(codeNode("Prepare Search Console windows", `const now = $now && typeof $now.toJSDate === "function" ? $now.toJSDate() : ($now instanceof Date ? $now : new Date()); const fmt = (d) => d.toISOString().slice(0, 10); const curEnd = new Date(now.getTime() - 86400000); const curStart = new Date(curEnd.getTime() - 27 * 86400000); const prevEnd = new Date(curStart.getTime() - 86400000); const prevStart = new Date(prevEnd.getTime() - 27 * 86400000); return [{ json: { current: { startDate: fmt(curStart), endDate: fmt(curEnd) }, previous: { startDate: fmt(prevStart), endDate: fmt(prevEnd) } } }];`, [400, 0]));
  nodes.push(gscNode("Fetch Search Console previous 28 days", `={{ JSON.stringify({ startDate: $json.previous.startDate, endDate: $json.previous.endDate, dimensions: ["page", "query"], rowLimit: 250 }) }}`, [600, -160]));
  nodes.push(gscNode("Fetch Search Console current 28 days", `={{ JSON.stringify({ startDate: $("Prepare Search Console windows").first().json.current.startDate, endDate: $("Prepare Search Console windows").first().json.current.endDate, dimensions: ["page", "query"], rowLimit: 250 }) }}`, [600, 160]));
  // Keep the two Search Console calls sequential so downstream nodes run once
  // (two incoming branches would execute the combined input/evaluator twice).
  nodes.push(codeNode("Prepare combined GSC input", `const windows = $("Prepare Search Console windows").first().json; const prev = $("Fetch Search Console previous 28 days").first().json; const cur = $input.first().json; return [{ json: { gsc: { current: { start_date: windows.current.startDate, end_date: windows.current.endDate, rows: cur.rows || [] }, previous: { start_date: windows.previous.startDate, end_date: windows.previous.endDate, rows: prev.rows || [] } } } }];`, [800, 0]));
  nodes.push(codeNode("Select source-backed brief", SELECT_SOURCE_BACKED_BRIEF_WITH_CATALOG_CODE, [900, 0]));
  nodes.push(codeNode("Prepare opportunity input", PREPARE_OPPORTUNITY_INPUT_CODE, [1000, 0]));
  nodes.push(codeNode("Evaluate daily opportunity", EVALUATE_OPPORTUNITY_CODE, [1200, 0]));
  nodes.push(ifNode("Selected eligible work?", "={{ $json.selected === true }}", [1400, 0]));
  nodes.push(codeNode("Report no eligible work", REPORT_CODE, [1400, 180]));
  nodes.push(codeNode("Prepare claim", PREPARE_CLAIM_CODE, [1600, 0]));
  nodes.push(mcpNode("Claim candidate", "epic-seo/claim", `{ idempotency_key: $json.idempotency_key, topic_key: $json.topic_key, intent_key: $json.intent_key, action: $json.action, base_slug: $json.base_slug, category: $json.category, evidence: $json.evidence, lease_seconds: 1800 }`, [1800, 0]));
  nodes.push(codeNode("Prepare freeze", PREPARE_FREEZE_CODE, [2000, 0]));
  nodes.push(ifNode("Claim acquired?", "={{ $json.blocked !== true }}", [2200, 0]));
  nodes.push(codeNode("Report claim blocker", REPORT_CODE, [2200, 180]));
  nodes.push(mcpNode("Freeze source-backed brief", "epic-seo/freeze-brief", `{ idempotency_key: $json.idempotency_key, brief: $json.brief }`, [2400, 0]));
  nodes.push(codeNode("Parse freeze result", PARSE_FREEZE_CODE, [2600, 0]));
  nodes.push(ifNode("Brief frozen?", "={{ $json.blocked !== true }}", [2800, 0]));
  nodes.push(codeNode("Report brief blocker", REPORT_CODE, [2800, 180]));
  nodes.push(codeNode("Prepare VI generation prompt", PREPARE_VI_GENERATION_CODE, [3000, 0]));
  nodes.push(aiNode("Generate Vietnamese draft", [3200, 0]));
  nodes.push(codeNode("Prepare VI evaluation prompt", PREPARE_VI_EVALUATION_CODE, [3400, 0]));
  nodes.push(aiNode("Evaluate Vietnamese separately", [3600, 0]));
  nodes.push(codeNode("Prepare translation prompt", PREPARE_TRANSLATION_CODE, [3800, 0]));
  nodes.push(aiNode("Translate & adapt six locales", [4000, 0]));
  nodes.push(codeNode("Prepare locale evaluation prompt", PREPARE_LOCALE_EVALUATION_CODE, [4200, 0]));
  nodes.push(aiNode("Evaluate six locales separately", [4400, 0]));
  nodes.push(codeNode("Prepare seven-locale validation input", PREPARE_VALIDATION_INPUT_CODE, [4600, 0]));
  nodes.push(codeNode("Validate seven-locale drafts", VALIDATE_SEVEN_LOCALES_CODE, [4800, 0]));
  nodes.push(ifNode("Seven locales valid?", "={{ $json.ok === true }}", [5000, 0]));
  nodes.push(codeNode("Report validation blocker", REPORT_CODE, [5000, 180]));
  nodes.push(mcpNode("Import approved media", "epic-seo/import-media", `{ assets: $("Select source-backed brief").first().json.brief.assets }`, [5100, 0]));
  nodes.push(codeNode("Parse media import", PARSE_MEDIA_IMPORT_CODE, [5250, 0]));
  nodes.push(codeNode("Render localized media captions", RENDER_LOCALIZED_MEDIA_CODE, [5400, 0]));
  nodes.push(codeNode("Split locale drafts", SPLIT_LOCALE_DRAFTS_CODE, [5550, 0]));
  nodes.push(mcpNode("Save locale draft", "epic-seo/save-draft", SAVE_DRAFT_PARAMS, [5400, 0]));
  nodes.push(codeNode("Collect saved draft hashes", `const req = $("Split locale drafts").first().json; const results = $input.all().map((i) => i.json); return [{ json: { idempotency_key: req.idempotency_key, expected_brief_hash: req.expected_brief_hash, saved: results } }];`, [5600, 0]));
  nodes.push(mcpNode("Validate draft set", "epic-seo/validate-drafts", `{ idempotency_key: $json.idempotency_key, expected_brief_hash: $json.expected_brief_hash, correction_pass: false }`, [5800, 0]));
  nodes.push(codeNode("Parse validation result", PARSE_VALIDATE_CODE, [6000, 0]));

  connect(connections, "Schedule Daily 07:00", "Read pipeline state");
  connect(connections, "Read pipeline state", "Check blockers & plan inventory");
  connect(connections, "Check blockers & plan inventory", "Not blocked?");
  connect(connections, "Not blocked?", "Prepare inventory request", 0);
  connect(connections, "Not blocked?", "Report blocked", 1);
  connect(connections, "Prepare inventory request", "Fetch journal inventory");
  connect(connections, "Fetch journal inventory", "Attach inventory page metadata");
  connect(connections, "Attach inventory page metadata", "Accumulate inventory pages");
  connect(connections, "Accumulate inventory pages", "More inventory pages?");
  connect(connections, "More inventory pages?", "Next inventory page", 0);
  connect(connections, "Next inventory page", "Fetch journal inventory");
  connect(connections, "More inventory pages?", "Prepare Search Console windows", 1);
  connect(connections, "Prepare Search Console windows", "Fetch Search Console previous 28 days");
  connect(connections, "Fetch Search Console previous 28 days", "Fetch Search Console current 28 days");
  connect(connections, "Fetch Search Console current 28 days", "Prepare combined GSC input");
  connect(connections, "Prepare combined GSC input", "Select source-backed brief");
  connect(connections, "Select source-backed brief", "Prepare opportunity input");
  connect(connections, "Prepare opportunity input", "Evaluate daily opportunity");
  connect(connections, "Evaluate daily opportunity", "Selected eligible work?");
  connect(connections, "Selected eligible work?", "Prepare claim", 0);
  connect(connections, "Selected eligible work?", "Report no eligible work", 1);
  connect(connections, "Prepare claim", "Claim candidate");
  connect(connections, "Claim candidate", "Prepare freeze");
  connect(connections, "Prepare freeze", "Claim acquired?");
  connect(connections, "Claim acquired?", "Freeze source-backed brief", 0);
  connect(connections, "Claim acquired?", "Report claim blocker", 1);
  connect(connections, "Freeze source-backed brief", "Parse freeze result");
  connect(connections, "Parse freeze result", "Brief frozen?");
  connect(connections, "Brief frozen?", "Prepare VI generation prompt", 0);
  connect(connections, "Brief frozen?", "Report brief blocker", 1);
  connect(connections, "Prepare VI generation prompt", "Generate Vietnamese draft");
  connect(connections, "Generate Vietnamese draft", "Prepare VI evaluation prompt");
  connect(connections, "Prepare VI evaluation prompt", "Evaluate Vietnamese separately");
  connect(connections, "Evaluate Vietnamese separately", "Prepare translation prompt");
  connect(connections, "Prepare translation prompt", "Translate & adapt six locales");
  connect(connections, "Translate & adapt six locales", "Prepare locale evaluation prompt");
  connect(connections, "Prepare locale evaluation prompt", "Evaluate six locales separately");
  connect(connections, "Evaluate six locales separately", "Prepare seven-locale validation input");
  connect(connections, "Prepare seven-locale validation input", "Validate seven-locale drafts");
  connect(connections, "Validate seven-locale drafts", "Seven locales valid?");
  connect(connections, "Seven locales valid?", "Import approved media", 0);
  connect(connections, "Seven locales valid?", "Report validation blocker", 1);
  connect(connections, "Import approved media", "Parse media import");
  connect(connections, "Parse media import", "Render localized media captions");
  connect(connections, "Render localized media captions", "Split locale drafts");
  connect(connections, "Split locale drafts", "Save locale draft");
  connect(connections, "Save locale draft", "Collect saved draft hashes");
  connect(connections, "Collect saved draft hashes", "Validate draft set");
  connect(connections, "Validate draft set", "Parse validation result");

  // Remove unused helper node not connected.
  const names = new Set(Object.keys(connections).concat(...Object.values(connections).flatMap((c) => c.main.flat().map((e) => e.node))));
  const filtered = nodes.filter((n) => names.has(n.name));
  return {
    name: "EPIC SEO v1 — Daily 07:00 Compare, Brief & Seven-Locale Drafts",
    active: false,
    versionId: "epic-seo-v1-daily-draft-2026-12-21",
    settings: { executionOrder: "v1", timezone: "Asia/Ho_Chi_Minh", saveDataErrorExecution: "all", saveDataSuccessExecution: "all" },
    meta: { epicSeoVersion: "v1", legacyWorkflowId: "9PINB9jyIt58j9Wo", legacyStatus: "archived", stagingRequired: true, activationGate: "staging+credential checks" },
    tags: [{ name: "epic-seo-v1" }, { name: "inactive-import" }],
    nodes: filtered,
    connections,
  };
}

function buildThursday() {
  const nodes = [];
  const connections = {};
  let y = 0;
  nodes.push(scheduleNode("Schedule Daily 09:00 Autopublish", "0 9 * * *", [-1400, y]));
  nodes.push(mcpNode("Read state for publish", "epic-seo/get-state", "{}", [-1200, y]));
  nodes[nodes.length - 1].parameters.body = `={{ JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "mcp-adapter-execute-ability", arguments: { ability_name: "epic-seo/get-state", parameters: {} } } }) }}`;
  nodes.push(codeNode("Prepare publish selection input", PARSE_STATE_CODE, [-1000, y]));
  nodes.push(codeNode("Select eligible same-day manifest", SELECT_PUBLISH_SET_CODE, [-800, y]));
  nodes.push(ifNode("Eligible set?", "={{ $json.selected === true }}", [-600, y]));
  nodes.push(codeNode("Report no publish set", REPORT_CODE, [-600, y + 180]));
  nodes.push(codeNode("Prepare publish request", PREPARE_PUBLISH_BODY_CODE, [-400, y]));
  nodes.push(mcpNode("Publish exact seven-draft set", "epic-seo/publish", `$json.rpc_parameters`, [-200, y]));
  nodes.push(codeNode("Parse publish result", PARSE_PUBLISH_CODE, [0, y]));
  nodes.push(ifNode("Publish succeeded?", "={{ $json.ok === true }}", [200, y]));
  nodes.push(mcpNode("Reconcile publication receipt", "epic-seo/reconcile-publication", `{ publication_key: $json.publication_key }`, [200, y + 200]));
  nodes.push(codeNode("Split published posts", SPLIT_PUBLISHED_POSTS_CODE, [400, y]));
  nodes.push(mcpNode("Reread published post", "epic-seo/reread-journal", `{ post_id: $json.post_id }`, [600, y]));
  nodes.push(codeNode("Summarize reread posts", `const results = $input.all().map((i) => i.json.result?.content?.[0]?.text || i.json); return [{ json: { status: "published_reread", publication_key: $("Split published posts").first().json.publication_key, posts: results } }];`, [800, y]));

  // Verification branch 09:15
  const yVerify = 420;
  nodes.push(scheduleNode("Schedule Daily 09:15 Verify", "15 9 * * *", [-1400, yVerify]));
  nodes.push(mcpNode("Read state for verify", "epic-seo/get-state", "{}", [-1200, yVerify]));
  nodes[nodes.length - 1].parameters.body = `={{ JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "mcp-adapter-execute-ability", arguments: { ability_name: "epic-seo/get-state", parameters: {} } } }) }}`;
  nodes.push(codeNode("Parse verify state", PARSE_STATE_CODE, [-1000, yVerify]));
  nodes.push(codeNode("Prepare verify requests", PREPARE_VERIFY_REQUESTS_CODE, [-800, yVerify]));
  nodes.push(ifNode("Has verification targets?", "={{ $json.skipped !== true }}", [-600, yVerify]));
  nodes.push(codeNode("Report no verification targets", REPORT_CODE, [-600, yVerify + 180]));
  nodes.push(publicGetNode("Fetch public verification pages", "={{ $json.url }}", [-400, yVerify]));
  nodes.push(codeNode("Merge verification responses", MERGE_VERIFY_RESPONSES_CODE, [-300, yVerify]));
  nodes.push(codeNode("Evaluate public verification", EVALUATE_PUBLIC_VERIFY_CODE, [-200, yVerify]));
  nodes.push(codeNode("Report verification", `const result = $input.first().json; return [{ json: { status: result.ok ? "verified" : (result.actionable ? "actionable_alert" : "awaiting_propagation"), report: result.report, index: result.index, html: result.html, sitemap: result.sitemap, robots: result.robots } }];`, [0, yVerify]));

  // Propagation recheck at 90 minutes (10:30)
  const yRecheck = 840;
  nodes.push(scheduleNode("Schedule Daily 10:30 Recheck (+90m)", "30 10 * * *", [-1400, yRecheck]));
  nodes.push(mcpNode("Read state for recheck", "epic-seo/get-state", "{}", [-1200, yRecheck]));
  nodes[nodes.length - 2].parameters.body = `={{ JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "mcp-adapter-execute-ability", arguments: { ability_name: "epic-seo/get-state", parameters: {} } } }) }}`;
  nodes.push(codeNode("Parse recheck state", PARSE_STATE_CODE, [-1000, yRecheck]));
  nodes.push(codeNode("Prepare 90m recheck requests", PREPARE_VERIFY_REQUESTS_CODE.replace("const input = $input.first().json;", "const input = { ...$input.first().json, profile: 'recheck' };"), [-800, yRecheck]));
  nodes.push(ifNode("Has recheck targets?", "={{ $json.skipped !== true }}", [-600, yRecheck]));
  nodes.push(codeNode("Report no recheck targets", REPORT_CODE, [-600, yRecheck + 180]));
  nodes.push(publicGetNode("Fetch public recheck pages", "={{ $json.url }}", [-400, yRecheck]));
  nodes.push(codeNode("Merge recheck responses", MERGE_RECHECK_RESPONSES_CODE, [-300, yRecheck]));
  nodes.push(codeNode("Evaluate propagation recheck", EVALUATE_PUBLIC_VERIFY_CODE, [-200, yRecheck]));
  nodes.push(codeNode("Report recheck", `const result = $input.first().json; return [{ json: { status: result.ok ? "recheck_passed" : (result.actionable ? "actionable_alert" : "awaiting_propagation"), report: result.report, index: result.index, html: result.html, sitemap: result.sitemap, robots: result.robots } }];`, [0, yRecheck]));

  // 28/56 day review observer (daily; only emits due rows)
  const yReview = 1260;
  nodes.push(scheduleNode("Schedule Daily 09:00 Review 28/56 days", "0 9 * * *", [-1400, yReview]));
  nodes.push(mcpNode("Read state for reviews", "epic-seo/get-state", "{}", [-1200, yReview]));
  nodes[nodes.length - 2].parameters.body = `={{ JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "mcp-adapter-execute-ability", arguments: { ability_name: "epic-seo/get-state", parameters: {} } } }) }}`;
  nodes.push(codeNode("Parse review state", PARSE_STATE_CODE, [-1000, yReview]));
  nodes.push(codeNode("Prepare review inputs", PICK_LATEST_PUBLISHED_STATE_CODE, [-800, yReview]));
  nodes.push(codeNode("Select 28/56-day reviews", SELECT_REVIEWS_CODE, [-600, yReview]));
  nodes.push(codeNode("Report review windows", `const report = $input.first().json; return [{ json: { status: report.due_count ? "review_due" : "no_review_due", ...report } }];`, [-400, yReview]));

  connect(connections, "Schedule Daily 09:00 Autopublish", "Read state for publish");
  connect(connections, "Read state for publish", "Prepare publish selection input");
  connect(connections, "Prepare publish selection input", "Select eligible same-day manifest");
  connect(connections, "Select eligible same-day manifest", "Eligible set?");
  connect(connections, "Eligible set?", "Prepare publish request", 0);
  connect(connections, "Eligible set?", "Report no publish set", 1);
  connect(connections, "Prepare publish request", "Publish exact seven-draft set");
  connect(connections, "Publish exact seven-draft set", "Parse publish result");
  connect(connections, "Parse publish result", "Publish succeeded?");
  connect(connections, "Publish succeeded?", "Split published posts", 0);
  connect(connections, "Publish succeeded?", "Reconcile publication receipt", 1);
  connect(connections, "Split published posts", "Reread published post");
  connect(connections, "Reread published post", "Summarize reread posts");

  connect(connections, "Schedule Daily 09:15 Verify", "Read state for verify");
  connect(connections, "Read state for verify", "Parse verify state");
  connect(connections, "Parse verify state", "Prepare verify requests");
  connect(connections, "Prepare verify requests", "Has verification targets?");
  connect(connections, "Has verification targets?", "Fetch public verification pages", 0);
  connect(connections, "Has verification targets?", "Report no verification targets", 1);
  connect(connections, "Fetch public verification pages", "Merge verification responses");
  connect(connections, "Merge verification responses", "Evaluate public verification");
  connect(connections, "Evaluate public verification", "Report verification");

  connect(connections, "Schedule Daily 10:30 Recheck (+90m)", "Read state for recheck");
  connect(connections, "Read state for recheck", "Parse recheck state");
  connect(connections, "Parse recheck state", "Prepare 90m recheck requests");
  connect(connections, "Prepare 90m recheck requests", "Has recheck targets?");
  connect(connections, "Has recheck targets?", "Fetch public recheck pages", 0);
  connect(connections, "Has recheck targets?", "Report no recheck targets", 1);
  connect(connections, "Fetch public recheck pages", "Merge recheck responses");
  connect(connections, "Merge recheck responses", "Evaluate propagation recheck");
  connect(connections, "Evaluate propagation recheck", "Report recheck");

  connect(connections, "Schedule Daily 09:00 Review 28/56 days", "Read state for reviews");
  connect(connections, "Read state for reviews", "Parse review state");
  connect(connections, "Parse review state", "Prepare review inputs");
  connect(connections, "Prepare review inputs", "Select 28/56-day reviews");
  connect(connections, "Select 28/56-day reviews", "Report review windows");

  const names = new Set(Object.keys(connections).concat(...Object.values(connections).flatMap((c) => c.main.flat().map((e) => e.node))));
  const filtered = nodes.filter((n) => names.has(n.name));
  return {
    name: "EPIC SEO v1 — Daily 09:00 Autopublish, Public Verify & 28/56-Day Review",
    active: false,
    versionId: "epic-seo-v1-daily-publish-2026-12-21",
    settings: { executionOrder: "v1", timezone: "Asia/Ho_Chi_Minh", saveDataErrorExecution: "all", saveDataSuccessExecution: "all" },
    meta: { epicSeoVersion: "v1", legacyWorkflowId: "vC843aMTrDah4cSn", legacyStatus: "archived", stagingRequired: true, activationGate: "staging+credential checks" },
    tags: [{ name: "epic-seo-v1" }, { name: "inactive-import" }],
    nodes: filtered,
    connections,
  };
}

const tuesday = buildTuesday();
const thursday = buildThursday();
writeFileSync(join(here, "epic-seo-tuesday.workflow.json"), JSON.stringify(tuesday, null, 2) + "\n");
writeFileSync(join(here, "epic-seo-thursday.workflow.json"), JSON.stringify(thursday, null, 2) + "\n");
console.log(`wrote epic-seo-tuesday.workflow.json (${tuesday.nodes.length} nodes), epic-seo-thursday.workflow.json (${thursday.nodes.length} nodes)`);
