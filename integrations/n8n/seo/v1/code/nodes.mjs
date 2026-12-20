// Inline n8n Code node sources for the versioned EPIC SEO workspace workflows.
// These strings are embedded verbatim into the generated inactive workflow JSON
// and are executed by the Vitest contract tests with isolated fixtures.

export const MCP_URL = "https://admin.epicroastery.coffee/wp-json/mcp/mcp-adapter-default-server";
export const MCP_DRAFT_PLACEHOLDER_CREDENTIAL = {
  httpCustomAuth: {
    id: "CONFIGURE_EPIC_WORDPRESS_MCP_SEO_DRAFT_CREDENTIAL_IN_N8N",
    name: "EPIC WordPress MCP + SEO Draft",
  },
};
export const MCP_PUBLISH_PLACEHOLDER_CREDENTIAL = {
  httpCustomAuth: {
    id: "CONFIGURE_EPIC_WORDPRESS_MCP_SEO_PUBLISH_CREDENTIAL_IN_N8N",
    name: "EPIC WordPress MCP + SEO Publish",
  },
};
export const AI_PLACEHOLDER_CREDENTIAL = {
  deepSeekApi: {
    id: "CONFIGURE_EPIC_SEO_AI_CREDENTIAL_IN_N8N",
    name: "EPIC SEO AI (DeepSeek)",
  },
};
export const GSC_PLACEHOLDER_CREDENTIAL = {
  googleOAuth2Api: {
    id: "CONFIGURE_EPIC_SEARCH_CONSOLE_CREDENTIAL_IN_N8N",
    name: "EPIC Search Console (read-only)",
  },
};

export const CHECK_BLOCKERS_CODE = String.raw`
const raw = $input.first().json;
function parseEnvelope(value) {
  if (!value || typeof value !== "object") return { error: "empty_mcp_response" };
  if (value.error) return { error: value.error.message || "jsonrpc_error" };
  const content = value.result && value.result.content;
  if (!Array.isArray(content) || !content[0] || typeof content[0].text !== "string") {
    return { error: "invalid_mcp_envelope" };
  }
  let payload;
  try { payload = JSON.parse(content[0].text); } catch { return { error: "invalid_ability_json" }; }
  if (value.result.isError) return { error: payload.code || "ability_error", payload };
  return { payload };
}
const parsed = parseEnvelope(raw);
if (parsed.error) return [{ json: { blocked: true, code: parsed.error, message: "Không đọc được trạng thái MCP.", state: null } }];
const state = parsed.payload || {};
const controls = state.controls || {};
const blockers = Array.isArray(state.blockers) ? state.blockers : [];
if (controls.paused || controls.hold) {
  return [{ json: { blocked: true, code: controls.paused ? "pipeline_paused" : "pipeline_held", message: controls.reason || "Đường chạy SEO đang bị chặn.", state } }];
}
const draftReady = state.credentials && state.credentials.draft_configured === true;
const separate = !state.credentials || state.credentials.separate !== false;
if (!draftReady || !separate) {
  return [{ json: { blocked: true, code: !draftReady ? "seo_draft_credential_unconfigured" : "seo_credentials_not_separate", message: "Khóa tạo bản nháp chưa sẵn sàng hoặc chưa tách khỏi khóa xuất bản.", state } }];
}
const fatal = blockers.find((b) => ["seo_draft_credential_unconfigured", "seo_credentials_not_separate", "publication_receipt_needs_reconcile"].includes(b.code));
if (fatal) return [{ json: { blocked: true, code: fatal.code, message: fatal.message || "Có chặn toàn cục.", state } }];
return [{ json: { blocked: false, state, statuses: ["publish", "draft", "pending", "private", "future", "trash"], page: 1, per_page: 100 } }];
`;

export const ACCUMULATE_INVENTORY_CODE = String.raw`
function parseEnvelope(value) {
  if (!value || typeof value !== "object") throw new Error("empty_mcp_response");
  if (value.error) throw new Error(value.error.message || "jsonrpc_error");
  const content = value.result && value.result.content;
  if (!Array.isArray(content) || !content[0] || typeof content[0].text !== "string") throw new Error("invalid_mcp_envelope");
  const payload = JSON.parse(content[0].text);
  if (value.result.isError) throw new Error(payload.code || "ability_error");
  return payload;
}
const all = $input.all();
const results = [];
const store = $getWorkflowStaticData("global");
const execKey = (typeof $execution !== "undefined" && $execution && $execution.id) ? String($execution.id) : "default";
for (const item of all) {
  const page = Number(item.json.page || 1);
  if (page <= 1) store["seoInventory_" + execKey] = { items: [], seen: {} };
  const acc = store["seoInventory_" + execKey] || { items: [], seen: {} };
  const payload = parseEnvelope(item.json.response || item.json);
  for (const row of Array.isArray(payload.items) ? payload.items : []) {
    const key = String(row.post_id || row.wordpress_slug || "") + "|" + String(row.status || "");
    if (key !== "|" && acc.seen[key]) continue;
    if (key !== "|") acc.seen[key] = true;
    acc.items.push(row);
  }
  store["seoInventory_" + execKey] = acc;
  results.push({ json: {
    page: payload.page || page,
    total: payload.total || acc.items.length,
    hasMore: payload.has_more === true,
    nextPage: (payload.page || page) + 1,
    statuses: payload.statuses || item.json.statuses,
    per_page: payload.per_page || item.json.per_page || 100,
    inventory: { items: acc.items, total: payload.total || acc.items.length, page: payload.page || page, has_more: payload.has_more === true },
  } });
}
return results;
`;

export const SELECT_SOURCE_BACKED_BRIEF_CODE = String.raw`
const catalog = __APPROVED_BRIEF_CATALOG__;
const gscInput = $input.first().json || {};
const gsc = gscInput.gsc || gscInput;
const stateItem = $("Check blockers & plan inventory").first().json || {};
const state = stateItem.state || {};
const inventoryItem = $("Accumulate inventory pages").last().json || {};
const inventory = inventoryItem.inventory || { items: [] };
function normalizeIntent(v) {
  return String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}
const usedSlugs = new Set();
const usedIntents = new Set();
for (const item of Array.isArray(inventory.items) ? inventory.items : []) {
  const slug = normalizeIntent(item.base_slug || item.wordpress_slug || "");
  const intent = normalizeIntent(item.intent_key || "");
  if (slug) usedSlugs.add(slug);
  if (intent) usedIntents.add(intent);
}
for (const candidate of Array.isArray(state.candidates) ? state.candidates : []) {
  if (["archived", "rejected"].includes(candidate.status)) continue;
  const slug = normalizeIntent(candidate.base_slug || candidate.baseSlug || "");
  const intent = normalizeIntent(candidate.intent_key || candidate.intentKey || "");
  if (slug) usedSlugs.add(slug);
  if (intent) usedIntents.add(intent);
}
const briefs = Array.isArray(catalog.briefs) ? catalog.briefs : [];
const chosen = briefs.find((brief) => {
  if (!brief || typeof brief !== "object") return false;
  const slug = normalizeIntent(brief.base_slug || "");
  const intent = normalizeIntent(brief.keyword_primary || "");
  return Boolean(slug && intent) && !usedSlugs.has(slug) && !usedIntents.has(intent);
});
if (!chosen) {
  return [{ json: { gsc, brief: null, catalog_version: catalog.version || "", approved_at: catalog.approved_at || "", code: "no_unused_approved_brief", message: "Không còn đề bài nguồn đã duyệt cho intent mới." } }];
}
const facts = Array.isArray(chosen.facts) ? chosen.facts : [];
const assets = Array.isArray(chosen.assets) ? chosen.assets : [];
const valid = facts.length > 0
  && facts.every((fact) => fact && fact.id && fact.text && /^https?:\/\//.test(String(fact.source || "")))
  && assets.every((asset) => asset && asset.approved === true && asset.url && asset.id);
if (!valid) {
  return [{ json: { gsc, brief: null, catalog_version: catalog.version || "", approved_at: catalog.approved_at || "", code: "invalid_brief_source", message: "Đề bài trong danh mục đã duyệt thiếu dữ kiện nguồn công khai hoặc ảnh chưa duyệt." } }];
}
return [{ json: {
  gsc,
  brief: chosen,
  brief_id: chosen.id || "",
  catalog_version: catalog.version || "",
  approved_at: catalog.approved_at || "",
  source: "versioned_approved_brief_catalog",
} }];
`;

export const PREPARE_OPPORTUNITY_INPUT_CODE = String.raw`
const gscInput = $input.first().json || {};
const gsc = gscInput.gsc || ($("Prepare combined GSC input").first().json || {}).gsc || gscInput;
const stateItem = $("Check blockers & plan inventory").first().json || {};
const inventoryItem = $("Accumulate inventory pages").last().json || {};
const briefItem = $("Select source-backed brief").first().json || {};
const now = $now && typeof $now.toJSDate === "function" ? $now.toJSDate() : ($now instanceof Date ? $now : new Date());
return [{ json: {
  state: stateItem.state || {},
  inventory: inventoryItem.inventory || { items: [] },
  gsc,
  now: now.toISOString(),
  brief: briefItem.brief || null,
  brief_source: {
    catalog_version: briefItem.catalog_version || "",
    approved_at: briefItem.approved_at || "",
    brief_id: briefItem.brief_id || "",
    code: briefItem.code || "",
    message: briefItem.message || "",
  },
  correction_passes: stateItem.correction_passes || 0,
} }];
`;

export const EVALUATE_OPPORTUNITY_CODE = String.raw`
const input = $input.first().json || {};
const state = input.state || {};
const inventory = input.inventory || { items: [] };
const gsc = input.gsc || {};
const brief = input.brief || null;
const now = new Date(input.now || Date.now());
const LOCALES = ["vi", "en", "ru", "hi", "zh", "ko", "ja"];
function parseDate(v) {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(v + "T00:00:00Z");
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v ? null : d;
}
function dayDiff(a, b) { return Math.round((b.getTime() - a.getTime()) / 86400000); }
function normalizeIntent(v) {
  return String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}
function validWindow(win) {
  if (!win) return false;
  const start = parseDate(win.start_date || win.startDate);
  const end = parseDate(win.end_date || win.endDate);
  if (!start || !end) return false;
  if (dayDiff(start, end) !== 27) return false;
  const vnToday = new Date(now.getTime() + 7 * 3600000).toISOString().slice(0, 10);
  if ((win.end_date || win.endDate) > vnToday) return false;
  return Array.isArray(win.rows);
}
function skip(code, message, extra) {
  return [{ json: { selected: false, skipped: true, code, message, ...(extra || {}) } }];
}
const current = gsc.current || gsc.currentWindow;
const previous = gsc.previous || gsc.previousWindow;
if (!validWindow(current) || !validWindow(previous)) {
  return skip("incomplete_search_console_windows", "Hai cửa sổ Search Console phải đủ tròn 28 ngày và không vượt ngày hiện tại.");
}
const curStart = parseDate(current.start_date || current.startDate);
const prevEnd = parseDate(previous.end_date || previous.endDate);
if (dayDiff(prevEnd, curStart) !== 1) {
  return skip("incomplete_search_console_windows", "Cửa sổ 28 ngày trước phải kết thúc ngay trước cửa sổ hiện tại.");
}
const controls = state.controls || {};
if (controls.paused || controls.hold) return skip(controls.paused ? "pipeline_paused" : "pipeline_held", controls.reason || "Đường chạy đang bị chặn.");
const sevenDaysAgo = new Date(now.getTime() - 7 * 86400000);
const recentSets = (Array.isArray(state.candidates) ? state.candidates : []).filter((c) => {
  if (!["drafted", "validated", "published", "brief_frozen"].includes(c.status)) return false;
  const created = new Date(c.createdAt || c.created_at || c.updatedAt || c.updated_at || 0);
  return !Number.isNaN(created.getTime()) && created >= sevenDaysAgo && created <= now;
});
if (recentSets.length >= 2) {
  return skip("rolling_seven_day_limit", "Đã có 2 bộ bài trong cửa sổ 7 ngày cuộn; dừng tạo bộ mới.");
}
if (!brief || typeof brief !== "object") return skip("missing_evidence", "Thiếu đề bài nguồn cho chủ đề được chọn.");
const facts = Array.isArray(brief.facts) ? brief.facts : [];
if (!facts.length || facts.some((f) => !f || !f.id || !f.text || !/^https?:\/\//.test(String(f.source || "")))) {
  return skip("missing_evidence", "Đề bài cần ít nhất một dữ kiện đã xác minh kèm nguồn công khai.");
}
const assets = Array.isArray(brief.assets) ? brief.assets : [];
if (assets.some((a) => !a || a.approved !== true || !a.url)) {
  return skip("unapproved_asset", "Mọi ảnh trong đề bài phải được duyệt rõ ràng.");
}
const keyword = normalizeIntent(brief.keyword_primary || brief.keywordPrimary || "");
if (!keyword) return skip("invalid_brief", "Thiếu từ khóa chính.");
const requested = brief.target || {};
const existingCandidates = (Array.isArray(state.candidates) ? state.candidates : []).filter((c) => !["archived", "rejected", "published"].includes(c.status));
const rows = current.rows || [];
function rowForPage(item) {
  const baseUrl = item.destination_url || "";
  return rows.find((r) => {
    const page = String((r.keys && r.keys[0]) || r.page || "");
    const slug = page.split("/").filter(Boolean).pop() || "";
    return (baseUrl && page && baseUrl === page) || (slug && slug === item.base_slug) || (slug && slug === item.wordpress_slug);
  }) || null;
}
function rowDelta(row) {
  if (!row) return null;
  const prevRow = (previous.rows || []).find((p) => String((p.keys && p.keys[0]) || p.page || "") === String((row.keys && row.keys[0]) || row.page || ""));
  const clicks = Number(row.clicks || 0), prevClicks = Number(prevRow ? prevRow.clicks || 0 : 0);
  const impressions = Number(row.impressions || 0), prevImpressions = Number(prevRow ? prevRow.impressions || 0 : 0);
  return { clicks, prevClicks, impressions, prevImpressions, position: Number(row.position || 0), dropped: clicks < prevClicks || impressions < prevImpressions };
}
let target = null;
let action = "create";
if (requested.action === "refresh" || brief.action === "refresh") {
  const slugKey = normalizeIntent(requested.base_slug || brief.base_slug || keyword);
  const published = (inventory.items || []).filter((i) => i.status === "publish" && normalizeIntent(i.base_slug || "") === slugKey);
  if (!published.length) return skip("refresh_target_missing", "Không tìm thấy bài đã xuất bản để làm mới.");
  const vi = published.find((i) => i.locale === "vi") || published[0];
  target = { base_slug: vi.base_slug, intent_key: vi.intent_key || normalizeIntent(vi.base_slug), destination_url: vi.destination_url, post_id: vi.post_id, locale: vi.locale };
  action = "refresh";
} else {
  const briefSlug = normalizeIntent(brief.base_slug || requested.base_slug || "");
  const refreshCandidate = (inventory.items || [])
    .filter((i) => i.status === "publish" && briefSlug && normalizeIntent(i.base_slug || "") === briefSlug)
    .map((item) => ({ item, delta: rowDelta(rowForPage(item)) }))
    .find((entry) => entry.delta && entry.delta.dropped);
  if (refreshCandidate) {
    const item = refreshCandidate.item;
    target = { base_slug: item.base_slug, intent_key: item.intent_key || normalizeIntent(item.base_slug), destination_url: item.destination_url, post_id: item.post_id, locale: item.locale };
    action = "refresh";
  } else {
    const baseSlug = normalizeIntent(requested.base_slug || brief.base_slug || keyword).slice(0, 100).replace(/-+$/, "");
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)+$/.test(baseSlug)) return skip("invalid_slug", "base_slug phải là các từ thường nối bằng một dấu gạch.");
    const duplicate = (inventory.items || []).find((i) => normalizeIntent(i.base_slug || "") === baseSlug || normalizeIntent(i.intent_key || "") === keyword)
      || existingCandidates.find((c) => normalizeIntent(c.baseSlug || c.base_slug || "") === baseSlug || normalizeIntent(c.intentKey || c.intent_key || "") === keyword);
    if (duplicate) return skip("duplicate_intent", "Đã có bài/đề bài khác nhắm cùng intent hoặc destination.");
    target = { base_slug: baseSlug, intent_key: keyword, destination_url: null, post_id: null, locale: "vi" };
  }
}
const duplicateActive = existingCandidates.find((c) => normalizeIntent(c.baseSlug || c.base_slug || "") === target.base_slug || normalizeIntent(c.intentKey || c.intent_key || "") === target.intent_key);
if (duplicateActive) return skip("duplicate_intent", "Một đề bài đang hoạt động đã nhắm cùng intent/destination.");
return [{ json: {
  selected: true,
  action,
  topic_key: target.base_slug,
  intent_key: target.intent_key,
  base_slug: target.base_slug,
  category: brief.category || "roastery-update",
  evidence: facts,
  brief,
  target,
  gsc_window: { current_start: current.start_date || current.startDate, current_end: current.end_date || current.endDate, previous_start: previous.start_date || previous.startDate, previous_end: previous.end_date || previous.endDate },
} }];
`;

export const VALIDATE_SEVEN_LOCALES_CODE = String.raw`
const input = $input.first().json || {};
const brief = input.brief || {};
const drafts = input.drafts || {};
const evaluations = input.evaluations || {};
const correctionPass = Number(input.correctionPass || input.correction_passes || 0);
const LOCALES = ["vi", "en", "ru", "hi", "zh", "ko", "ja"];
const factIds = new Set((Array.isArray(brief.facts) ? brief.facts : []).map((f) => f && f.id).filter(Boolean));
const assetIds = new Set((Array.isArray(brief.assets) ? brief.assets : []).filter((a) => a && a.approved === true).map((a) => a.id).filter(Boolean));
const baseSlug = String(input.base_slug || brief.base_slug || "").trim();
const errors = [];
if (correctionPass > 1) errors.push({ code: "correction_limit_exceeded", message: "Chỉ được một lượt sửa chất lượng." });
if (!factIds.size) errors.push({ code: "missing_evidence", message: "Thiếu dữ kiện đã xác minh." });
if (!/^[a-z0-9]+(?:-[a-z0-9]+)+$/.test(baseSlug)) errors.push({ code: "invalid_slug", message: "Thiếu base_slug hợp lệ." });
const ordered = [];
for (const locale of LOCALES) {
  const draft = drafts[locale];
  if (!draft || typeof draft !== "object") {
    errors.push({ code: "incomplete_locales", locale, message: "Thiếu bản nháp " + locale });
    continue;
  }
  const title = typeof draft.title === "string" ? draft.title.trim() : "";
  const excerpt = typeof draft.excerpt === "string" ? draft.excerpt.trim() : "";
  const content = typeof draft.content_html === "string" ? draft.content_html.trim() : "";
  if (title.length < 8 || excerpt.length < 20 || content.length < 120) {
    errors.push({ code: "draft_quality", locale, message: "Bản nháp " + locale + " quá ngắn hoặc thiếu tiêu đề/mô tả/nội dung." });
  }
  const expectedSlug = locale === "vi" ? baseSlug : baseSlug + "-" + locale;
  if (draft.slug && draft.slug !== expectedSlug) {
    errors.push({ code: "slug_contract_mismatch", locale, message: "Slug phải giữ quy ước WordPress: " + expectedSlug });
  }
  const sourceIds = Array.isArray(draft.sourceIds) ? draft.sourceIds : [];
  if (!sourceIds.length || sourceIds.some((id) => !factIds.has(id)) || new Set(sourceIds).size !== sourceIds.length) {
    errors.push({ code: "source_contract_invalid", locale, message: "sourceIds của " + locale + " phải là tập con khác rỗng, không trùng của dữ kiện đã chốt." });
  }
  const usedAssets = Array.isArray(draft.assetIds) ? draft.assetIds : [];
  if (usedAssets.some((id) => !assetIds.has(id))) {
    errors.push({ code: "unapproved_asset", locale, message: "Bản nháp " + locale + " dùng ảnh chưa duyệt." });
  }
  const evaluation = evaluations[locale];
  if (!evaluation || typeof evaluation !== "object") {
    errors.push({ code: "evaluation_missing", locale, message: "Chưa chấm chất lượng riêng cho " + locale });
  } else if (evaluation.passed === false) {
    if (correctionPass >= 1) {
      errors.push({ code: "correction_limit_exceeded", locale, message: "Đánh giá " + locale + " chưa đạt sau lượt sửa duy nhất." });
    } else {
      errors.push({ code: "quality_correction_required", locale, message: "Đánh giá " + locale + " chưa đạt; còn một lượt sửa." });
    }
  }
  ordered.push({ locale, slug: expectedSlug, title, excerpt, content_html: content, sourceIds, assetIds: usedAssets });
}
if (ordered.length !== LOCALES.length) errors.push({ code: "incomplete_locales", message: "Cần đủ 7 ngôn ngữ." });
if (errors.length) return [{ json: { ok: false, code: errors[0].code, errors, drafts: ordered } }];
return [{ json: { ok: true, locale_count: 7, brief_hash: input.brief_hash || "", correction_passes: correctionPass, drafts: ordered } }];
`;

export const SELECT_PUBLISH_SET_CODE = String.raw`
const input = $input.first().json || {};
const state = input.state || {};
const now = new Date(input.now || Date.now());
const controls = state.controls || {};
const blockers = Array.isArray(state.blockers) ? state.blockers : [];
function skip(code, message, extra) {
  return [{ json: { selected: false, skipped: true, code, message, ...(extra || {}) } }];
}
if (controls.paused || controls.hold) return skip(controls.paused ? "pipeline_paused" : "pipeline_held", controls.reason || "Đường chạy đang bị chặn.");
const credentials = state.credentials || {};
if (credentials.publish_configured !== true) return skip("seo_publish_credential_unconfigured", "Chưa cấu hình khóa xuất bản.");
if (credentials.separate === false) return skip("seo_credentials_not_separate", "Khóa xuất bản chưa tách khỏi khóa nháp.");
const receiptBlocker = blockers.find((b) => ["publication_receipt_needs_reconcile", "seo_publish_credential_unconfigured", "seo_credentials_not_separate"].includes(b.code));
if (receiptBlocker) return skip(receiptBlocker.code, receiptBlocker.message || "Có phiếu xuất bản cần đối soát.");
const LOCALES = ["vi", "en", "ru", "hi", "zh", "ko", "ja"];
const fmt = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Ho_Chi_Minh", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false, year: "numeric", month: "2-digit", day: "2-digit" });
const candidates = Array.isArray(state.candidates) ? state.candidates : [];
const publishedIds = new Set((Array.isArray(state.receipts) ? state.receipts : []).filter((r) => r.status === "published").map((r) => r.candidate_id));
const uncertain = (Array.isArray(state.receipts) ? state.receipts : []).filter((r) => ["pending", "partial", "uncertain"].includes(r.status));
if (uncertain.length) return skip("publication_receipt_needs_reconcile", "Có phiếu xuất bản đang chờ/không chắc chắn; cần đối soát trước.", { receipt: uncertain[0] });
const eligible = [];
const reasons = [];
for (const candidate of candidates) {
  if (candidate.status !== "validated") {
    if (candidate.status === "held") reasons.push({ candidate_id: candidate.id, code: "candidate_held" });
    continue;
  }
  if (!candidate.briefHash && !candidate.brief_hash) { reasons.push({ candidate_id: candidate.id, code: "missing_brief" }); continue; }
  const locales = Array.isArray(candidate.locales) ? candidate.locales : [];
  const present = new Set(locales.map((l) => l.locale));
  if (LOCALES.some((l) => !present.has(l))) { reasons.push({ candidate_id: candidate.id, code: "incomplete_locales" }); continue; }
  const unvalidated = locales.filter((l) => l.validated !== true || l.status === "changed_after_validation" || (l.contentHash && l.validated && l.validated !== true));
  if (unvalidated.length || locales.some((l) => l.status === "changed_after_validation")) { reasons.push({ candidate_id: candidate.id, code: "edits_after_validation" }); continue; }
  if (publishedIds.has(candidate.id)) { reasons.push({ candidate_id: candidate.id, code: "already_published" }); continue; }
  const createdAt = new Date(candidate.createdAt || candidate.created_at || candidate.updated_at || 0);
  if (Number.isNaN(createdAt.getTime())) { reasons.push({ candidate_id: candidate.id, code: "missing_created_at" }); continue; }
  const ageHours = (now.getTime() - createdAt.getTime()) / 3600000;
  if (ageHours < 0 || ageHours > 72) { reasons.push({ candidate_id: candidate.id, code: "outside_72h_window" }); continue; }
  const parts = Object.fromEntries(fmt.formatToParts(createdAt).map((p) => [p.type, p.value]));
  const hhmm = parts.hour + ":" + parts.minute;
  if (parts.weekday !== "Tue" || hhmm < "09:00") { reasons.push({ candidate_id: candidate.id, code: "not_tuesday_0900_set" }); continue; }
  eligible.push(candidate);
}
if (!eligible.length) return skip("no_eligible_set", "Không có bộ 7 bản đã kiểm duyệt đủ điều kiện trong 72 giờ.", { reasons });
if (eligible.length > 1) return skip("multiple_eligible_sets", "Có nhiều hơn một bộ đủ điều kiện; cần kiểm tra thủ công.", { candidate_ids: eligible.map((c) => c.id) });
const chosen = eligible[0];
const tuesday = Object.fromEntries(fmt.formatToParts(new Date(chosen.createdAt || chosen.created_at)).map((p) => [p.type, p.value]));
const publicationKey = "seo-" + (chosen.baseSlug || chosen.base_slug) + "-" + tuesday.year + tuesday.month + tuesday.day;
return [{ json: {
  selected: true,
  candidate: chosen,
  publication_key: publicationKey,
  publish_parameters: {
    idempotency_key: input.claim_idempotency_key || chosen.claim_idempotency_key || "",
    publication_key: publicationKey,
    expected_brief_hash: chosen.briefHash || chosen.brief_hash || "",
  },
  locales: chosen.locales,
  action: chosen.action,
} }];
`;

export const EVALUATE_PUBLIC_VERIFY_CODE = String.raw`
const firstItem = $input.first().json || {};
let input;
if (Array.isArray(firstItem.pages)) {
  input = firstItem;
} else {
  const all = $input.all();
  const meta = firstItem.verification || {};
  const htmlPages = [];
  let sitemap = { status: 0, urls: [] };
  for (const item of all) {
    const j = item.json || {};
    const status = Number(j.statusCode || (j.response && j.response.status) || j.status || 0);
    const body = typeof j.body === "string" ? j.body : "";
    if (j.kind === "sitemap" || String(j.url || "").endsWith("sitemap.xml")) {
      const urls = [];
      const re = /<loc>([^<]+)<[/]loc>/g;
      let match;
      while ((match = re.exec(body))) urls.push(match[1].trim());
      sitemap = { status, urls };
    } else {
      const canonicalMatch = body.match(/<link[^>]+rel="canonical"[^>]+href="([^"]+)"/i);
      const h1Match = body.match(/<h1[^>]*>([^]*?)<[/]h1>/i);
      const h1 = h1Match ? h1Match[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() : "";
      const expected = j.expected || {};
      const contentPresent = body.length > 800 && (!expected.title || body.includes(expected.title.split(" ")[0]));
      const noindex = /<meta[^>]+name=["']robots["'][^>]+content=["'][^"']*noindex/i.test(body);
      htmlPages.push({ url: j.url, status, html: { status, canonical: canonicalMatch ? canonicalMatch[1] : "", h1, contentPresent, noindex } });
    }
  }
  input = {
    pages: htmlPages,
    sitemap,
    expected: meta.expected || [],
    publishedAt: meta.publishedAt,
    checkedAt: meta.checkedAt,
    profile: meta.profile,
    forceFinal: meta.profile === "recheck",
  };
}
const publishedAt = new Date(input.publishedAt || input.published_at || 0);
const checkedAt = new Date(input.checkedAt || input.checked_at || Date.now());
const pages = Array.isArray(input.pages) ? input.pages : [];
const sitemap = input.sitemap || {};
const expected = Array.isArray(input.expected) ? input.expected : [];
const minutesSince = Number.isNaN(publishedAt.getTime()) ? null : (checkedAt.getTime() - publishedAt.getTime()) / 60000;
const inGrace = input.forceFinal !== true && minutesSince !== null && minutesSince >= 0 && minutesSince < 90;
const sitemapUrls = new Set((Array.isArray(sitemap.urls) ? sitemap.urls : []).map(String));
const sitemapFetchFailed = Number(sitemap.status || 0) < 200 || Number(sitemap.status || 0) >= 300;
const byUrl = {};
for (const page of pages) byUrl[page.url] = page;
const htmlFailures = [], sitemapMissing = [], noindexDetected = [], awaitingHtml = [], awaitingSitemap = [], propagation = [];
for (const item of expected) {
  const page = byUrl[item.url] || null;
  const html = (page && page.html) || page || {};
  const status = Number(html.status || (page && page.status) || 0);
  const htmlOk = status >= 200 && status < 300 && html.canonical === item.url && html.h1 === item.title && html.contentPresent === true;
  const noindex = html.noindex === true || /noindex/i.test(String(html.metaRobots || ""));
  if (noindex) noindexDetected.push(item.url);
  if (!htmlOk) {
    if (inGrace) awaitingHtml.push(item.url);
    else htmlFailures.push({ url: item.url, reason: status >= 200 && status < 300 ? "canonical_h1_or_content_mismatch" : "http_" + status });
  }
  const inSitemap = sitemapUrls.has(item.url);
  if (!inSitemap) {
    if (sitemapFetchFailed) {
      if (!inGrace) sitemapMissing.push({ url: item.url, reason: "sitemap_fetch_failed" });
    } else if (inGrace) awaitingSitemap.push(item.url);
    else sitemapMissing.push({ url: item.url, reason: "sitemap_missing" });
  }
}
if (inGrace && (awaitingHtml.length || awaitingSitemap.length)) propagation.push("within_90_minute_grace");
const htmlActionable = htmlFailures.length > 0;
const sitemapActionable = sitemapMissing.length > 0;
const actionable = htmlActionable || sitemapActionable || noindexDetected.length > 0;
return [{ json: {
  ok: !htmlActionable && !sitemapActionable && noindexDetected.length === 0 && awaitingHtml.length === 0 && awaitingSitemap.length === 0,
  profile: input.profile || (inGrace && !input.forceFinal ? "propagation_grace" : "final"),
  minutes_since_publish: minutesSince === null ? null : Math.round(minutesSince),
  index: { status: "unknown", checked: false, reason: "Không suy đoán trạng thái index từ HTML/sitemap; cần URL Inspection thủ công." },
  html: { passed: htmlActionable === false && awaitingHtml.length === 0, failures: htmlFailures, awaiting: awaitingHtml },
  sitemap: { fetched: !sitemapFetchFailed, missing: sitemapMissing, awaiting: awaitingSitemap },
  robots: { noindex_detected: noindexDetected },
  propagation,
  actionable,
  report: {
    html: htmlActionable ? "fail" : (inGrace ? "awaiting_propagation" : "pass"),
    sitemap: sitemapActionable ? "missing" : (inGrace ? "awaiting_propagation" : "present"),
    index: "unknown",
  },
} }];
`;

export const SELECT_REVIEWS_CODE = String.raw`
const input = $input.first().json || {};
const now = new Date(input.now || Date.now());
const reviews = Array.isArray(input.reviews) ? input.reviews : [];
const vnDate = (d) => new Date(d.getTime() + 7 * 3600000).toISOString().slice(0, 10);
const today = vnDate(now);
const due = [];
for (const review of reviews) {
  const published = new Date(review.publishedAt || review.published_at || 0);
  if (Number.isNaN(published.getTime())) continue;
  if (review.completed === true) continue;
  for (const days of [28, 56]) {
    const dueDate = new Date(published.getTime() + days * 86400000);
    const dueKey = vnDate(dueDate);
    const completedKey = days === 28 ? "review_28_completed" : "review_56_completed";
    if (review[completedKey] === true || (review.reviews && review.reviews[days] && review.reviews[days].completed === true)) continue;
    if (today >= dueKey) {
      due.push({
        candidate_id: review.candidateId || review.candidate_id || "",
        base_slug: review.baseSlug || review.base_slug || "",
        days,
        due_date: dueKey,
        overdue_days: Math.max(0, Math.round((new Date(today + "T00:00:00Z") - new Date(dueKey + "T00:00:00Z")) / 86400000)),
      });
    }
  }
}
return [{ json: { checked_on: today, due, due_count: due.length, next_steps: due.map((d) => "Đánh giá " + d.days + " ngày cho " + d.base_slug) } }];
`;

export const ASSEMBLE_MCP_CALL_CODE = String.raw`
const input = $input.first().json || {};
return [{ json: { rpc: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "mcp-adapter-execute-ability", arguments: { ability_name: input.ability_name, parameters: input.parameters } } } } }];
`;
