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
  const payload = parseEnvelope(item.json.response || item.json);
  const payloadPage = Number(payload.page);
  const page = Number.isFinite(payloadPage) && payloadPage > 0 ? payloadPage : Number(item.json.page || 1);
  if (page <= 1) store["seoInventory_" + execKey] = { items: [], seen: {} };
  const acc = store["seoInventory_" + execKey] || { items: [], seen: {} };
  for (const row of Array.isArray(payload.items) ? payload.items : []) {
    const key = String(row.post_id || row.wordpress_slug || "") + "|" + String(row.status || "");
    if (key !== "|" && acc.seen[key]) continue;
    if (key !== "|") acc.seen[key] = true;
    acc.items.push(row);
  }
  store["seoInventory_" + execKey] = acc;
  results.push({ json: {
    page,
    total: payload.total || acc.items.length,
    hasMore: payload.has_more === true,
    nextPage: page + 1,
    statuses: payload.statuses || item.json.statuses,
    per_page: payload.per_page || item.json.per_page || 100,
    inventory: { items: acc.items, total: payload.total || acc.items.length, page, has_more: payload.has_more === true },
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
const nowRaw = typeof $now !== "undefined" ? $now : new Date();
const now = nowRaw && typeof nowRaw.toJSDate === "function" ? nowRaw.toJSDate() : (nowRaw instanceof Date ? nowRaw : new Date());
const vnDay = new Date(now.getTime() + 7 * 3600000);
const today = vnDay.toISOString().slice(0, 10);
const weekday = vnDay.getUTCDay();
function normalizeIntent(v) {
  return String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}
function parseIsoDate(v) {
  const raw = String(v || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const date = new Date(raw + "T00:00:00Z");
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== raw ? null : date;
}
function validBrief(brief) {
  if (!brief || typeof brief !== "object") return false;
  const facts = Array.isArray(brief.facts) ? brief.facts : [];
  const assets = Array.isArray(brief.assets) ? brief.assets : [];
  return facts.length > 0
    && facts.every((fact) => fact && fact.id && fact.text && /^https?:\/\//.test(String(fact.source || "")))
    && assets.every((asset) => asset && asset.approved === true && asset.url && asset.id);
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
  if (["archived", "rejected", "claimed", "brief_frozen"].includes(candidate.status)) continue;
  const slug = normalizeIntent(candidate.base_slug || candidate.baseSlug || "");
  const intent = normalizeIntent(candidate.intent_key || candidate.intentKey || "");
  if (slug) usedSlugs.add(slug);
  if (intent) usedIntents.add(intent);
}
const campaigns = Array.isArray(catalog.campaigns) ? catalog.campaigns : [];
const todayDate = parseIsoDate(today) || new Date(today + "T00:00:00Z");
const weekStartDate = new Date(todayDate.getTime() - ((weekday + 6) % 7) * 86400000);
const weekEndDate = new Date(weekStartDate.getTime() + 6 * 86400000);
const weekStart = weekStartDate.toISOString().slice(0, 10);
const weekEnd = weekEndDate.toISOString().slice(0, 10);
function vnDateOf(value) {
  const d = new Date(value || 0);
  if (Number.isNaN(d.getTime())) return "";
  return new Date(d.getTime() + 7 * 3600000).toISOString().slice(0, 10);
}
const publishedWeek = (state.campaign_weekly && Array.isArray(state.campaign_weekly.weeks))
  ? state.campaign_weekly.weeks.find((week) => week && week.week_start === weekStart)
  : null;
const candidateById = new Map((Array.isArray(state.candidates) ? state.candidates : []).map((c) => [c.id, c]));
function publishedCountForCampaign(campaignId) {
  if (publishedWeek && publishedWeek.campaigns && publishedWeek.campaigns[campaignId]) {
    return Number(publishedWeek.campaigns[campaignId].published_count || 0);
  }
  return (Array.isArray(state.receipts) ? state.receipts : []).filter((receipt) => {
    if (!receipt || receipt.status !== "published") return false;
    const day = vnDateOf(receipt.completed_at || receipt.completedAt || receipt.updated_at || receipt.updatedAt);
    if (day < weekStart || day > weekEnd) return false;
    const candidate = candidateById.get(receipt.candidate_id) || {};
    return (candidate.campaign_id || candidate.campaignId || "") === campaignId;
  }).length;
}
const scheduledToday = (Array.isArray(state.scheduled_publications) ? state.scheduled_publications : [])
  .filter((row) => row && row.status === "staged" && row.schedule_day === today);
if (scheduledToday.length > 0) {
  return [{ json: {
    gsc,
    brief: null,
    brief_id: "",
    catalog_version: catalog.version || "",
    approved_at: catalog.approved_at || "",
    source: "scheduled_publication_today",
    code: "scheduled_publication_today",
    message: "Đã có bộ bảy ngôn ngữ được xếp lịch cho hôm nay theo giờ Việt Nam; không tạo thêm bộ.",
    scheduled_publication: scheduledToday[0],
    campaign_context: {
      today,
      weekday,
      weekly: { week_start: weekStart, week_end: weekEnd, scheduled_publication_today: true },
    },
  } }];
}
const briefs = Array.isArray(catalog.briefs) ? catalog.briefs : [];
const unused = briefs.filter((brief) => {
  if (!validBrief(brief)) return false;
  const slug = normalizeIntent(brief.base_slug || "");
  const intent = normalizeIntent(brief.keyword_primary || "");
  if (!slug || !intent || usedSlugs.has(slug) || usedIntents.has(intent)) return false;
  if (brief.valid_until && today > String(brief.valid_until)) return false;
  if (brief.starts_on && today < String(brief.starts_on)) return false;
  return true;
});
const activeCampaigns = campaigns.filter((campaign) => {
  if (!campaign || !campaign.id) return false;
  if (campaign.starts_on && today < campaign.starts_on) return false;
  if (campaign.valid_until && today > campaign.valid_until) return false;
  return true;
});
const activeCampaignIds = new Set(activeCampaigns.map((campaign) => campaign.id));
const campaignUnused = unused.filter((brief) => brief.campaign_id && activeCampaignIds.has(brief.campaign_id));
const nonCampaignUnused = unused.filter((brief) => !brief.campaign_id);
let chosen = null;
let selectionMode = "non_campaign_day";
let campaignContext = null;
let deferReason = "";
if (campaignUnused.length > 0) {
  const campaignBrief = campaignUnused[0];
  const campaign = activeCampaigns.find((item) => item.id === campaignBrief.campaign_id);
  const reservedWeekdays = Array.isArray(campaign.reserved_weekdays) ? campaign.reserved_weekdays : [];
  const reserved = reservedWeekdays.includes(weekday);
  const weeklyMin = Number(campaign.weekly_target_min || 2);
  const weeklyMax = Number(campaign.weekly_target_max || 3);
  const publishedThisWeek = publishedCountForCampaign(campaign.id);
  const endDate = parseIsoDate(campaign.valid_until) || todayDate;
  const endWeekStart = new Date(endDate.getTime() - ((endDate.getUTCDay() + 6) % 7) * 86400000);
  const weeksRemaining = Math.max(1, Math.round((endWeekStart.getTime() - weekStartDate.getTime()) / (7 * 86400000)) + 1);
  const backlogRemaining = campaignUnused.filter((brief) => brief.campaign_id === campaign.id).length;
  let eligible = false;
  if (!reserved) {
    deferReason = "not_reserved_weekday";
    selectionMode = "non_campaign_day";
  } else if (publishedThisWeek >= weeklyMax) {
    deferReason = "weekly_campaign_max_reached";
    selectionMode = "campaign_deferred";
  } else if (publishedThisWeek < weeklyMin) {
    eligible = backlogRemaining > 0;
    deferReason = eligible ? "" : "campaign_backlog_exhausted";
  } else if (backlogRemaining - 1 >= weeklyMin * Math.max(0, weeksRemaining - 1)) {
    // Allow an optional third post only when the finite backlog still keeps
    // the 2/week minimum funded through the campaign's final week.
    eligible = true;
  } else {
    deferReason = "weekly_pacing_preserves_backlog_through_campaign_end";
    selectionMode = "campaign_deferred";
  }
  campaignContext = {
    campaign_id: campaign.id,
    starts_on: campaign.starts_on || "",
    valid_until: campaign.valid_until || "",
    today,
    weekday,
    reserved_weekdays: reservedWeekdays,
    weekly: {
      week_start: weekStart,
      week_end: weekEnd,
      published_count: publishedThisWeek,
      target_min: weeklyMin,
      target_max: weeklyMax,
      backlog_remaining: backlogRemaining,
      remaining_weeks: weeksRemaining,
      scheduled_publication_today: false,
      selection_mode: eligible ? "campaign_reserved_slot" : selectionMode,
      defer_reason: deferReason,
    },
    eligible,
  };
  if (eligible) {
    chosen = campaignBrief;
    selectionMode = "campaign_reserved_slot";
  }
}
if (!chosen && nonCampaignUnused.length > 0) {
  chosen = nonCampaignUnused[0];
  if (!["campaign_deferred", "non_campaign_day"].includes(selectionMode)) selectionMode = "non_campaign_fallback";
}
if (!chosen) {
  const code = deferReason || "no_unused_approved_brief";
  const message = deferReason === "weekly_pacing_preserves_backlog_through_campaign_end"
    ? "Nhịp tuần giữ backlog nguồn cho các tuần còn lại của chiến dịch; hôm nay không có đề bài ngoài chiến dịch."
    : "Không còn đề bài nguồn đã duyệt cho intent mới.";
  return [{ json: {
    gsc,
    brief: null,
    catalog_version: catalog.version || "",
    approved_at: catalog.approved_at || "",
    code,
    message,
    campaign_context: campaignContext,
    selection_mode: selectionMode,
  } }];
}
return [{ json: {
  gsc,
  brief: chosen,
  brief_id: chosen.id || "",
  catalog_version: catalog.version || "",
  approved_at: catalog.approved_at || "",
  source: "versioned_approved_brief_catalog",
  campaign_context: campaignContext,
  selection_mode: selectionMode,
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
    selection_mode: briefItem.selection_mode || "",
  },
  campaign_context: briefItem.campaign_context || null,
  scheduled_publication: briefItem.scheduled_publication || null,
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
function vnDateOf(value) {
  const d = new Date(value || 0);
  if (Number.isNaN(d.getTime())) return "";
  return new Date(d.getTime() + 7 * 3600000).toISOString().slice(0, 10);
}
const vnToday = new Date(now.getTime() + 7 * 3600000).toISOString().slice(0, 10);
const scheduledToday = (Array.isArray(state.scheduled_publications) ? state.scheduled_publications : [])
  .filter((row) => row && row.status === "staged" && row.schedule_day === vnToday);
if (scheduledToday.length > 0) {
  return skip("scheduled_publication_today", "Đã có bộ bảy ngôn ngữ được xếp lịch xuất bản hôm nay theo giờ Việt Nam; không tạo bộ mới.", { scheduled_publication: scheduledToday[0] });
}
const campaignContext = input.campaign_context || null;
if (brief && typeof brief === "object" && brief.campaign_id) {
  if (brief.valid_until && vnToday > String(brief.valid_until)) {
    return skip("campaign_expired", "Đề bài chiến dịch đã hết hạn theo ngày Việt Nam.", { campaign_context: campaignContext, valid_until: brief.valid_until });
  }
  if (brief.starts_on && vnToday < String(brief.starts_on)) {
    return skip("campaign_not_started", "Đề bài chiến dịch chưa đến ngày bắt đầu.", { campaign_context: campaignContext, starts_on: brief.starts_on });
  }
  if (campaignContext && campaignContext.campaign_id && campaignContext.campaign_id !== brief.campaign_id) {
    return skip("campaign_context_mismatch", "Đề bài không khớp bối cảnh chiến dịch đã chọn.", { campaign_context: campaignContext });
  }
  if (campaignContext && campaignContext.eligible === false) {
    return skip(campaignContext.weekly?.defer_reason || "campaign_not_eligible", "Chiến dịch chưa đến lượt hoặc đang được điều tiết nhịp tuần.", { campaign_context: campaignContext });
  }
}
const todaySets = (Array.isArray(state.candidates) ? state.candidates : []).filter((c) => {
  if (!c || ["archived", "rejected", "claimed", "brief_frozen"].includes(c.status)) return false;
  const day = c.manifest_date || c.manifestDate || vnDateOf(c.created_at || c.createdAt || c.updated_at || c.updatedAt);
  return day && day === vnToday;
});
if (todaySets.length > 0) {
  return skip("daily_draft_limit", "Đã có bộ đề bài trong ngày hôm nay theo giờ Việt Nam; mỗi ngày chỉ tạo một bộ.");
}
if (!brief || typeof brief !== "object") return skip((input.brief_source && input.brief_source.code) || "missing_evidence", "Thiếu đề bài nguồn cho chủ đề được chọn.", { campaign_context: campaignContext, brief_source: input.brief_source || null });
const facts = Array.isArray(brief.facts) ? brief.facts : [];
if (!facts.length || facts.some((f) => !f || !f.id || !f.text || !/^https?:\/\//.test(String(f.source || "")))) {
  return skip("missing_evidence", "Đề bài cần ít nhất một dữ kiện đã xác minh kèm nguồn công khai.");
}
const assets = Array.isArray(brief.assets) ? brief.assets : [];
function validAsset(a) {
  if (!a || a.approved !== true) return false;
  const url = String(a.url || a.sourceImageUrl || "");
  if (!url) return false;
  if (url.startsWith("/assets/")) return !url.includes("..");
  const rightsOk = ["partner", "owned", "cc-by"].includes(String(a.rights || ""));
  const evidenceOk = typeof a.evidence === "string" && a.evidence.trim().length > 0;
  const urlsOk = /^https:\/\//.test(String(a.sourcePageUrl || "")) && /^https:\/\//.test(String(a.sourceImageUrl || ""));
  const ccOk = a.rights !== "cc-by" || (typeof a.author === "string" && a.author.trim().length > 0 && /^https:\/\//.test(String(a.licenseUrl || "")));
  return rightsOk && evidenceOk && urlsOk && ccOk;
}
if (assets.length > 0 && assets.some((a) => !validAsset(a))) {
  return skip("unapproved_asset", "Mọi ảnh trong đề bài phải được duyệt rõ ràng; ảnh ngoài cần quyền tải lại thương mại, bằng chứng, tác giả và giấy phép.");
}
const keyword = normalizeIntent(brief.keyword_primary || brief.keywordPrimary || "");
if (!keyword) return skip("invalid_brief", "Thiếu từ khóa chính.");
const requested = brief.target || {};
const existingCandidates = (Array.isArray(state.candidates) ? state.candidates : []).filter((c) => !["archived", "rejected", "published", "claimed", "brief_frozen"].includes(c.status));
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
  campaign_context: campaignContext,
  weekly_campaign_tracking: campaignContext ? campaignContext.weekly : null,
  manifest_date: vnToday,
  manifest_generated_at: now.toISOString(),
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
const relatedSlugs = new Set(Array.isArray(brief.related_links) ? brief.related_links.filter((s) => typeof s === "string") : []);
const ctaPaths = brief.cta_path_i18n && typeof brief.cta_path_i18n === "object" ? brief.cta_path_i18n : {};
const ctaLabels = brief.cta_label_i18n && typeof brief.cta_label_i18n === "object" ? brief.cta_label_i18n : {};
const errors = [];
const factText = (Array.isArray(brief.facts) ? brief.facts : []).map((f) => String((f && f.text) || "")).join(" ");
const factNumbers = new Set((factText.match(/\d[\d.,]*/g) || []).map((value) => value.replace(/[^\d]/g, "")).filter(Boolean));
let commonCtaRoute = null;
if (correctionPass > 1) errors.push({ code: "correction_limit_exceeded", message: "Chỉ được một lượt sửa chất lượng." });
if (!factIds.size) errors.push({ code: "missing_evidence", message: "Thiếu dữ kiện đã xác minh." });
if (!/^[a-z0-9]+(?:-[a-z0-9]+)+$/.test(baseSlug)) errors.push({ code: "invalid_slug", message: "Thiếu base_slug hợp lệ." });
function normalizeText(v) {
  return String(v || "").replace(/<[^>]+>/g, " ").replace(/&[a-z#0-9]+;/gi, " ").replace(/\s+/g, " ").trim();
}
function parseAttrs(tag) {
  const attrs = {};
  const re = /([a-zA-Z0-9_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m;
  while ((m = re.exec(tag))) attrs[m[1].toLowerCase()] = m[2] !== undefined ? m[2] : m[3];
  return attrs;
}
function classTokens(attrs) {
  return String(attrs.class || "").toLowerCase().split(/\s+/).filter(Boolean);
}
function isButton(attrs) {
  return classTokens(attrs).some((c) => c === "wp-block-button__link" || c === "cta-button" || c === "btn" || c === "button");
}
const genericLabels = ["click here", "read more", "learn more", "here", "nhấn vào đây", "xem thêm", "đọc thêm", "tìm hiểu thêm", "详情", "点击这里", "了解更多", "こちら", "여기", "자세히 보기"];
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
  const expectedSlug = locale === "vi" ? baseSlug : baseSlug + "-" + locale;
  if (title.length < 8 || excerpt.length < 20 || content.length < 120) {
    errors.push({ code: "draft_quality", locale, message: "Bản nháp " + locale + " quá ngắn hoặc thiếu tiêu đề/mô tả/nội dung." });
  }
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
  if (!usedAssets.length) {
    errors.push({ code: "missing_approved_asset", locale, message: "Bản nháp " + locale + " cần chọn ít nhất một ảnh đã duyệt." });
  }
  if (/<(?:img|picture|source|svg|video|audio|figure|iframe)\b/i.test(content) || /!\[[^\]]*\]\([^)]*\)/.test(content) || /(?:https?:)?\/\/[^\s"'<>]+\.(?:png|jpe?g|gif|webp|svg)(?:[?#"'\s<>]|$)/i.test(content)) {
    errors.push({ code: "arbitrary_media_markup", locale, message: "Bản nháp " + locale + " không được tự chèn ảnh/URL ảnh; chỉ render ảnh đã duyệt qua luồng provenance." });
  }

  // Deterministic substantive-content gates (structure, decision support, sourcing, CTA and links),
  // not a length-only gate: shallow two-paragraph summaries cannot pass even if long enough.
  const h2Count = (content.match(/<h2\b/gi) || []).length;
  const h3Count = (content.match(/<h3\b/gi) || []).length;
  const pCount = (content.match(/<p\b/gi) || []).length;
  const liCount = (content.match(/<li\b/gi) || []).length;
  const ulCount = (content.match(/<ul\b/gi) || []).length;
  const olCount = (content.match(/<ol\b/gi) || []).length;
  const tableCount = (content.match(/<table\b/gi) || []).length;
  const visibleText = normalizeText(content);
  if (h2Count < 4 || pCount < 5) {
    errors.push({ code: "shallow_structure", locale, message: "Bản nháp " + locale + " quá mỏng: cần ít nhất 4 mục H2 và 5 đoạn triển khai có nội dung cụ thể." });
  }
  if (liCount < 4) {
    errors.push({ code: "missing_steps_or_checklist", locale, message: "Bản nháp " + locale + " cần danh sách bước hoặc tiêu chí/checklist có ít nhất 4 mục." });
  }
  const structuralSignals = (tableCount > 0 ? 1 : 0) + (olCount > 0 ? 1 : 0) + (ulCount > 0 ? 1 : 0) + (h3Count >= 3 ? 1 : 0);
  if (structuralSignals < 2) {
    errors.push({ code: "missing_comparison_or_example", locale, message: "Bản nháp " + locale + " cần bảng so sánh, ví dụ minh họa hoặc nhiều mục tiêu chí rõ ràng." });
  }
  if (!/usda/i.test(content)) {
    errors.push({ code: "missing_sourced_market_context", locale, message: "Bản nháp " + locale + " thiếu đoạn góc nhìn thị trường có nguồn USDA được nêu rõ." });
  }
  if (visibleText.length < 350) {
    errors.push({ code: "shallow_copy", locale, message: "Bản nháp " + locale + " thiếu nội dung thực chất để ra quyết định." });
  }

  const expectedCtaHref = String(ctaPaths[locale] || "");
  const expectedCtaLabel = String(ctaLabels[locale] || "").replace(/\s+/g, " ").trim();
  const anchors = [...content.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/gi)].map((m) => {
    const tag = m[0].slice(0, m[0].indexOf(">") + 1);
    const inner = m[0].replace(/^<a\b[^>]*>/i, "").replace(/<\/a>$/i, "");
    return { attrs: parseAttrs(tag), label: normalizeText(inner), href: (parseAttrs(tag).href || "").trim() };
  });
  const buttons = anchors.filter((a) => isButton(a.attrs));
  const ctaMatches = buttons.filter((a) => a.href === expectedCtaHref && expectedCtaLabel && a.label === expectedCtaLabel);
  if (!expectedCtaHref || !expectedCtaLabel) {
    errors.push({ code: "cta_contract_missing", locale, message: "Thiếu CTA đã duyệt cho " + locale });
  } else if (buttons.length !== 1 || ctaMatches.length !== 1) {
    const wrongHref = buttons.some((a) => a.href !== expectedCtaHref);
    const wrongLabel = buttons.some((a) => a.label !== expectedCtaLabel || a.label.toLowerCase().includes("click here") || genericLabels.includes(a.label.toLowerCase()));
    errors.push({
      code: wrongHref ? "invalid_cta_url" : (wrongLabel ? "invalid_cta_label" : (buttons.length === 0 ? "missing_cta" : "invalid_cta_button")),
      locale,
      message: "Bản nháp " + locale + " cần đúng một nút CTA hiển thị với URL " + expectedCtaHref + " và nhãn trợ năng đã bản địa hóa: " + expectedCtaLabel,
    });
  }
  if (expectedCtaHref) {
    if (!expectedCtaHref.startsWith("/" + locale + "/")) {
      errors.push({ code: "invalid_cta_locale_route", locale, message: "CTA của " + locale + " phải bắt đầu bằng /" + locale + "/." });
    }
    const suffix = expectedCtaHref.startsWith("/" + locale + "/") ? expectedCtaHref.slice(locale.length + 2) : expectedCtaHref;
    if (commonCtaRoute === null) commonCtaRoute = suffix;
    else if (commonCtaRoute !== suffix) {
      errors.push({ code: "cta_route_locale_mismatch", locale, message: "Đường dẫn CTA phải cùng một trang đích cho cả bảy ngôn ngữ." });
    }
    if (brief.campaign_id && !suffix.startsWith("promotion/")) {
      errors.push({ code: "campaign_cta_route_invalid", locale, message: "CTA chiến dịch phải trỏ đến trang ưu đãi đã bản địa hóa." });
    }
    const money = [...content.matchAll(/(\d{1,3}(?:[.,]\d{3})+|\d{4,})\s*(?:₫|VNĐ|VND|USD|\$|đồng|đ\b)/gi)];
    for (const match of money) {
      const digits = match[1].replace(/[^\d]/g, "");
      if (digits && !factNumbers.has(digits)) {
        errors.push({ code: "unsupported_price_or_currency", locale, message: "Bản nháp " + locale + " nêu giá hoặc tiền tệ không có trong dữ kiện đã chốt." });
        break;
      }
    }
  }
  const newsLinks = new Set();
  let journeyLinks = 0;
  for (const anchor of anchors) {
    if (classTokens(anchor.attrs).includes("journey-link")) journeyLinks += 1;
    const href = anchor.href;
    const locMatch = href.match(/^\/(vi|en|ru|hi|zh|ko|ja)\//);
    if (locMatch && locMatch[1] !== locale) {
      errors.push({ code: "locale_link_mismatch", locale, message: "Liên kết " + href + " trong bản " + locale + " phải dùng tiền tố /" + locale + "/." });
    }
    const newsPrefix = "/" + locale + "/news/";
    if (href.startsWith(newsPrefix)) {
      const slug = href.slice(newsPrefix.length).split(/[?#]/)[0].replace(/\/+$/, "");
      if (/-(?:en|ru|hi|zh|ko|ja)$/.test(slug)) {
        errors.push({ code: "locale_suffix_link", locale, message: "Liên kết nội bộ " + href + " phải dùng base-slug không kèm hậu tố ngôn ngữ." });
      }
      if (slug && slug !== baseSlug && relatedSlugs.has(slug)) newsLinks.add(slug);
    }
  }
  if (newsLinks.size < 2) {
    errors.push({ code: "missing_contextual_links", locale, message: "Bản nháp " + locale + " cần ít nhất 2 liên kết nội bộ liên quan từ danh mục slug đã duyệt." });
  }
  if (journeyLinks < 1) {
    errors.push({ code: "missing_journey_link", locale, message: "Bản nháp " + locale + " cần liên kết ngữ cảnh có class journey-link." });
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
  } else {
    const c = evaluation.checks;
    const claimsOk = Boolean(c) && (
      c.no_unsupported_claims_or_prices === true
      || c.claims_or_prices === false
      || (evaluation.passed === true && Array.isArray(evaluation.issues) && evaluation.issues.length === 0 && c.facts === true && c.claims_or_prices === true)
    );
    if (!c || c.facts !== true || c.reader_value !== true || c.structure !== true || c.cta !== true || !claimsOk) {
      errors.push({ code: "judge_checks_failed", locale, message: "Trọng tài độc lập chưa xác nhận đủ dữ kiện, giá trị người đọc, cấu trúc và CTA cho " + locale });
    }
  }
  ordered.push({ locale, slug: expectedSlug, title, excerpt, content_html: content, sourceIds, assetIds: usedAssets });
}
if (brief.campaign_id) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(brief.valid_until || ""))) {
    errors.push({ code: "campaign_validity_missing", message: "Đề bài chiến dịch phải có valid_until YYYY-MM-DD." });
  }
  if (commonCtaRoute && !commonCtaRoute.startsWith("promotion/")) {
    errors.push({ code: "campaign_cta_route_invalid", message: "CTA chiến dịch phải trỏ đến đường dẫn ưu đãi có tiền tố promotion/." });
  }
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
function vnDateOf(value) {
  const d = new Date(value || 0);
  if (Number.isNaN(d.getTime())) return "";
  return new Date(d.getTime() + 7 * 3600000).toISOString().slice(0, 10);
}
const today = vnDateOf(now);
if (controls.paused || controls.hold) return skip(controls.paused ? "pipeline_paused" : "pipeline_held", controls.reason || "Đường chạy đang bị chặn.");
const credentials = state.credentials || {};
if (credentials.publish_configured !== true) return skip("seo_publish_credential_unconfigured", "Chưa cấu hình khóa xuất bản.");
if (credentials.separate === false) return skip("seo_credentials_not_separate", "Khóa xuất bản chưa tách khỏi khóa nháp.");
const receiptBlocker = blockers.find((b) => ["publication_receipt_needs_reconcile", "seo_publish_credential_unconfigured", "seo_credentials_not_separate"].includes(b.code));
if (receiptBlocker) return skip(receiptBlocker.code, receiptBlocker.message || "Có phiếu xuất bản cần đối soát.");
const LOCALES = ["vi", "en", "ru", "hi", "zh", "ko", "ja"];
const candidates = Array.isArray(state.candidates) ? state.candidates : [];
const receipts = Array.isArray(state.receipts) ? state.receipts : [];
const publishedReceiptsToday = receipts.filter((r) => r && r.status === "published" && vnDateOf(r.completed_at || r.completedAt || r.updated_at || r.updatedAt || r.created_at || r.createdAt) === today);
if (publishedReceiptsToday.length > 0) {
  return skip("daily_publication_limit", "Đã có một bộ 7 bài được xuất bản trong ngày hôm nay theo giờ Việt Nam.", { publication_day: today, receipt: publishedReceiptsToday[0] });
}
const publishedIds = new Set(receipts.filter((r) => r && r.status === "published").map((r) => r.candidate_id));
const uncertain = receipts.filter((r) => r && ["pending", "partial", "uncertain"].includes(r.status));
if (uncertain.length) return skip("publication_receipt_needs_reconcile", "Có phiếu xuất bản đang chờ/không chắc chắn; cần đối soát trước.", { receipt: uncertain[0] });
const eligible = [];
const reasons = [];
for (const candidate of candidates) {
  if (!candidate || !["validated", "scheduled"].includes(candidate.status)) {
    if (candidate && candidate.status === "held") reasons.push({ candidate_id: candidate.id, code: "candidate_held" });
    continue;
  }
  const scheduledDay = candidate.scheduled_day || candidate.scheduledDay || "";
  if (scheduledDay) {
    const scheduledStatus = candidate.scheduled_status || candidate.scheduledStatus || "";
    if (scheduledStatus !== "staged") {
      reasons.push({ candidate_id: candidate.id, code: "scheduled_not_staged" });
      continue;
    }
    if (scheduledDay !== today) {
      reasons.push({ candidate_id: candidate.id, code: scheduledDay > today ? "scheduled_not_due" : "scheduled_day_missed" });
      continue;
    }
  } else if (candidate.status === "scheduled") {
    reasons.push({ candidate_id: candidate.id, code: "invalid_scheduled_state" });
    continue;
  }
  if (candidate.valid_until && today > String(candidate.valid_until)) {
    reasons.push({ candidate_id: candidate.id, code: "campaign_expired" });
    continue;
  }
  if (!candidate.briefHash && !candidate.brief_hash) { reasons.push({ candidate_id: candidate.id, code: "missing_brief" }); continue; }
  const locales = Array.isArray(candidate.locales) ? candidate.locales : [];
  const present = new Set(locales.map((l) => l.locale));
  if (LOCALES.some((l) => !present.has(l))) { reasons.push({ candidate_id: candidate.id, code: "incomplete_locales" }); continue; }
  const unvalidated = locales.filter((l) => l.validated !== true || l.status === "changed_after_validation" || (l.contentHash && l.validated && l.validated !== true));
  if (unvalidated.length || locales.some((l) => l.status === "changed_after_validation")) { reasons.push({ candidate_id: candidate.id, code: "edits_after_validation" }); continue; }
  if (publishedIds.has(candidate.id)) { reasons.push({ candidate_id: candidate.id, code: "already_published" }); continue; }
  const manifestDate = scheduledDay || candidate.manifest_date || candidate.manifestDate || vnDateOf(candidate.created_at || candidate.createdAt || candidate.updated_at || candidate.updatedAt);
  if (!manifestDate || manifestDate !== today) { reasons.push({ candidate_id: candidate.id, code: "not_same_day_manifest" }); continue; }
  eligible.push({ candidate, manifestDate, scheduled: Boolean(scheduledDay) });
}
if (!eligible.length) return skip("no_eligible_set", "Không có bộ 7 bản đã kiểm duyệt cùng ngày theo giờ Việt Nam.", { reasons, manifest_date: today });
if (eligible.length > 1) return skip("multiple_eligible_sets", "Có nhiều hơn một bộ đủ điều kiện trong ngày; cần kiểm tra thủ công.", { candidate_ids: eligible.map((e) => e.candidate.id) });
const { candidate: chosen, manifestDate, scheduled } = eligible[0];
const baseSlug = chosen.baseSlug || chosen.base_slug;
const publicationKey = "seo-" + baseSlug + "-" + manifestDate.replace(/-/g, "");
const claimIdempotencyKey = "seo-claim-" + baseSlug + "-" + manifestDate;
return [{ json: {
  selected: true,
  manifest_date: manifestDate,
  scheduled_publication: scheduled === true,
  schedule_day: chosen.scheduled_day || manifestDate,
  candidate: chosen,
  publication_key: publicationKey,
  publish_parameters: {
    idempotency_key: input.claim_idempotency_key || chosen.claim_idempotency_key || claimIdempotencyKey,
    candidate_id: chosen.id,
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
  const ctaPages = [];
  let sitemap = { status: 0, urls: [] };
  for (const item of all) {
    const j = item.json || {};
    const status = Number(j.statusCode || (j.response && j.response.status) || j.status || 0);
    const body = typeof j.body === "string" ? j.body : "";
    if (j.kind === "cta") {
      ctaPages.push({ url: j.url, status });
    } else if (j.kind === "sitemap" || String(j.url || "").endsWith("sitemap.xml")) {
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
    ctaRoutes: Array.isArray(meta.ctaRoutes) ? meta.ctaRoutes : [],
    ctaRequired: meta.ctaRequired === true,
    expectedLocaleCount: Number(meta.expectedLocaleCount || 0),
    ctaPages,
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
const ctaFailures = [], awaitingCta = [];
const ctaPagesByUrl = {};
for (const page of Array.isArray(input.ctaPages) ? input.ctaPages : []) ctaPagesByUrl[page.url] = page;
const ctaRoutes = Array.isArray(input.ctaRoutes) ? input.ctaRoutes : [];
for (const route of ctaRoutes) {
  const page = ctaPagesByUrl[route.url] || null;
  const status = page ? Number(page.status || 0) : 0;
  if (status < 200 || status >= 300) {
    if (inGrace) awaitingCta.push(route.url);
    else ctaFailures.push({ url: route.url, locale: route.locale || "", reason: status ? "http_" + status : "missing_response" });
  }
}
if (input.ctaRequired && ctaRoutes.length < Number(input.expectedLocaleCount || 0)) {
  ctaFailures.push({ url: "", locale: "", reason: "missing_cta_route_contract" });
}
if (inGrace && awaitingCta.length) propagation.push("cta_within_90_minute_grace");
const htmlActionable = htmlFailures.length > 0;
const sitemapActionable = sitemapMissing.length > 0;
const ctaActionable = ctaFailures.length > 0;
const actionable = htmlActionable || sitemapActionable || noindexDetected.length > 0 || ctaActionable;
const ctaAwaiting = awaitingCta.length > 0;
return [{ json: {
  ok: !htmlActionable && !sitemapActionable && noindexDetected.length === 0 && !ctaActionable && awaitingHtml.length === 0 && awaitingSitemap.length === 0 && !ctaAwaiting,
  profile: input.profile || (inGrace && !input.forceFinal ? "propagation_grace" : "final"),
  minutes_since_publish: minutesSince === null ? null : Math.round(minutesSince),
  index: { status: "unknown", checked: false, reason: "Không suy đoán trạng thái index từ HTML/sitemap; cần URL Inspection thủ công." },
  html: { passed: htmlActionable === false && awaitingHtml.length === 0, failures: htmlFailures, awaiting: awaitingHtml },
  sitemap: { fetched: !sitemapFetchFailed, missing: sitemapMissing, awaiting: awaitingSitemap },
  cta: { passed: ctaActionable === false && awaitingCta.length === 0, failures: ctaFailures, awaiting: awaitingCta, checked: ctaRoutes.length },
  robots: { noindex_detected: noindexDetected },
  propagation,
  actionable,
  report: {
    html: htmlActionable ? "fail" : (inGrace ? "awaiting_propagation" : "pass"),
    sitemap: sitemapActionable ? "missing" : (inGrace ? "awaiting_propagation" : "present"),
    cta: ctaActionable ? "fail" : (ctaAwaiting ? "awaiting_propagation" : "pass"),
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

export const PARSE_MEDIA_IMPORT_CODE = String.raw`
const raw = $input.first().json;
function parseEnvelope(value) {
  if (!value || typeof value !== "object") return { ok: false, error: "empty_mcp_response" };
  if (value.error) return { ok: false, error: value.error.message || "jsonrpc_error" };
  const content = value.result && value.result.content;
  if (!Array.isArray(content) || !content[0] || typeof content[0].text !== "string") return { ok: false, error: "invalid_mcp_envelope" };
  let payload;
  try { payload = JSON.parse(content[0].text); } catch { return { ok: false, error: "invalid_ability_json" }; }
  if (value.result.isError) return { ok: false, error: payload.code || "ability_error" };
  return { ok: true, payload };
}
const parsed = parseEnvelope(raw);
if (!parsed.ok) return [{ json: { ok: false, error: parsed.error, media: [] } }];
const payload = parsed.payload || {};
return [{ json: { ok: true, media: Array.isArray(payload.assets) ? payload.assets : [], processed: payload.processed || 0, manifest_date: payload.manifest_date || "" } }];
`;

export const RENDER_LOCALIZED_MEDIA_CODE = String.raw`
const validated = $("Validate seven-locale drafts").first().json || {};
const brief = ($("Select source-backed brief").first().json || {}).brief || {};
const payload = $input.first().json || {};
const imported = Array.isArray(payload.media) ? payload.media : [];
if (validated.ok !== true || !Array.isArray(validated.drafts)) return [{ json: validated }];
const briefAssets = Array.isArray(brief.assets) ? brief.assets : [];
const importedById = {};
for (const item of imported) if (item && item.id) importedById[item.id] = item;
const assets = briefAssets.map((a) => {
  const r = importedById[a.id] || {};
  const local = String(a.url || "").startsWith("/assets/");
  const status = r.status || (local ? "epic_asset" : "rejected");
  return {
    id: a.id,
    asset_id: r.asset_id || a.id,
    status,
    attachment_id: r.attachment_id || null,
    url: r.url || r.delivery_url || a.url || a.sourceImageUrl || "",
    alt: r.alt || a.alt || a.id,
    alt_i18n: r.alt_i18n && typeof r.alt_i18n === "object" ? r.alt_i18n : (a.alt_i18n || {}),
    credit: r.credit || a.credit || (local ? "EPIC Coffee Roaster" : (a.organization || a.author || "")),
    license_url: r.license_url || a.licenseUrl || "",
    source_page_url: r.source_page_url || a.sourcePageUrl || "",
    source_image_url: r.source_image_url || a.sourceImageUrl || a.url || "",
    author: r.author || a.author || "",
    organization: r.organization || a.organization || "",
    rights: r.rights || a.rights || (local ? "owned" : ""),
    changes: r.changes || a.changes || "",
    sha256: r.sha256 || a.sha256 || "",
    illustrative: r.illustrative === true || a.illustrative === true,
  };
});
const epicFallback = assets.filter((a) => String(a.url || "").startsWith("/assets/"));
const usableExternal = assets.filter((a) => ["imported", "deduped"].includes(a.status) && a.url && !String(a.url).startsWith("/assets/"));
const globalFallback = [{
  id: "asset-espresso-machine", asset_id: "asset-espresso-machine", status: "epic_asset", attachment_id: null,
  url: "/assets/espresso-machine.jpg", credit: "EPIC Coffee Roaster", rights: "owned", license_url: "", source_page_url: "", changes: "",
  alt: "Máy pha cà phê tại quầy EPIC Coffee Roaster",
  alt_i18n: {
    vi: "Máy pha cà phê tại quầy EPIC Coffee Roaster",
    en: "Espresso machine at the EPIC Coffee Roaster counter",
    ru: "Эспрессо-машина у стойки EPIC Coffee Roaster",
    hi: "EPIC Coffee Roaster काउंटर पर एस्प्रेसो मशीन",
    zh: "EPIC Coffee Roaster 吧台的意式咖啡机",
    ko: "EPIC Coffee Roaster 카운터의 에스프레소 머신",
    ja: "EPIC Coffee Roasterのカウンターにあるエスプレッソマシン",
  },
}];
const chosen = usableExternal.length ? usableExternal : (epicFallback.length ? epicFallback : globalFallback);
const labels = {
  vi: { caption: "Ảnh", illustrative: "Hình minh họa", license: "Giấy phép", changes: "Thay đổi" },
  en: { caption: "Photo", illustrative: "Illustrative image", license: "License", changes: "Changes" },
  ru: { caption: "Фото", illustrative: "Иллюстрация", license: "Лицензия", changes: "Изменения" },
  hi: { caption: "फ़ोटो", illustrative: "उदाहरण चित्र", license: "लाइसेंस", changes: "बदलाव" },
  zh: { caption: "照片", illustrative: "示意图", license: "许可", changes: "改动" },
  ko: { caption: "사진", illustrative: "예시 이미지", license: "라이선스", changes: "변경 사항" },
  ja: { caption: "写真", illustrative: "イメージ画像", license: "ライセンス", changes: "変更" },
};
function esc(v) {
  return String(v === undefined || v === null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function licenseLabel(url) {
  const m = String(url || "").match(/creativecommons\.org\/licenses\/(by(?:-[a-z]+)*)\/(\d\.\d)/i);
  return m ? "CC " + m[1].toUpperCase() + " " + m[2] : String(url || "");
}
function figureFor(asset, locale) {
  const l = labels[locale] || labels.en;
  const altText = (asset.alt_i18n && asset.alt_i18n[locale]) || asset.alt || asset.id;
  const creditText = asset.credit || asset.organization || asset.author || "EPIC Coffee Roaster";
  let sourceHtml = esc(creditText);
  if (asset.source_page_url) sourceHtml = '<a href="' + esc(asset.source_page_url) + '" rel="noopener noreferrer">' + sourceHtml + '</a>';
  let extra = "";
  if (asset.license_url) extra += ' · <a href="' + esc(asset.license_url) + '" rel="license noopener noreferrer">' + esc(licenseLabel(asset.license_url)) + '</a>';
  if (asset.changes && String(asset.changes).trim()) extra += ' · ' + esc(l.changes) + ': ' + esc(asset.changes);
  const captionText = asset.illustrative ? (l.illustrative || l.caption) : l.caption;
  return '<figure class="epic-seo-photo"><img src="' + esc(asset.url) + '" alt="' + esc(altText) + '" loading="lazy" /><figcaption>' + esc(captionText) + ': ' + sourceHtml + extra + '</figcaption></figure>';
}
const figures = {};
for (const locale of ["vi", "en", "ru", "hi", "zh", "ko", "ja"]) figures[locale] = chosen.map((a) => figureFor(a, locale)).join("");
const drafts = validated.drafts.map((draft) => {
  const figureHtml = figures[draft.locale] || "";
  return { ...draft, content_html: figureHtml + String(draft.content_html || ""), assetIds: chosen.map((a) => a.id) };
});
const manifest = chosen.map((a) => ({
  id: a.id, asset_id: a.asset_id, status: a.status, attachment_id: a.attachment_id, url: a.url,
  credit: a.credit, rights: a.rights, source_page_url: a.source_page_url, source_image_url: a.source_image_url,
  license_url: a.license_url, author: a.author, organization: a.organization, changes: a.changes, sha256: a.sha256, alt: a.alt,
}));
return [{ json: { ...validated, drafts, media_manifest: manifest } }];
`;

export const PARSE_GSC_SITEMAP_SYNC_CODE = String.raw`
const input = $input.first()?.json || {};
function readSubmitNode() {
  if (typeof $ === "undefined") return {};
  for (const name of ["Submit sitemap to Search Console (daily)", "Submit sitemap to Search Console"]) {
    try {
      const item = $(name).first()?.json;
      if (item !== undefined) return item;
    } catch {}
  }
  return {};
}
const submitResp = input.submitResponse || readSubmitNode();
const listResp = input.listResponse || input;
const sitemapUrl = "https://www.epicroastery.coffee/sitemap.xml";

function statusOf(resp) {
  if (!resp || typeof resp !== "object") return 0;
  if (typeof resp.statusCode === "number") return resp.statusCode;
  if (typeof resp.status === "number") return resp.status;
  if (resp.error && typeof resp.error.status === "number") return resp.error.status;
  if (resp.error && typeof resp.error.code === "number") return resp.error.code;
  if (resp.body && resp.body.error && typeof resp.body.error.code === "number") return resp.body.error.code;
  if (resp.sitemap || Array.isArray(resp.sitemap)) return 200;
  if (Object.keys(resp).length === 0) return 204;
  return 200;
}
function bodyOf(resp) {
  if (!resp || typeof resp !== "object") return {};
  if (resp.body && typeof resp.body === "object") return resp.body;
  return resp;
}

const submitStatus = statusOf(submitResp);
const submitBody = bodyOf(submitResp);
const submitErrMsg = String(submitBody?.error?.message || submitResp?.message || "");
let submitOutcome = "submitted";
let submitNote = "Đã gửi sitemap lên Google Search Console.";
if (submitStatus >= 200 && submitStatus < 300) {
  submitOutcome = "submitted";
} else if (submitStatus === 403 && /insufficient|permission|scope/i.test(submitErrMsg)) {
  submitOutcome = "scope_upgrade_required";
  submitNote = "Credential GSC hiện chỉ có quyền webmasters.readonly; cần thêm scope https://www.googleapis.com/auth/webmasters để tự submit sitemap.";
} else if (submitStatus === 401 || submitStatus === 403) {
  submitOutcome = "auth_error";
  submitNote = "Lỗi xác thực Google Search Console khi gửi sitemap (" + submitStatus + ").";
} else {
  submitOutcome = "http_error";
  submitNote = "Không gửi được sitemap lên Google Search Console (HTTP " + submitStatus + ").";
}

const listStatus = statusOf(listResp);
const listBody = bodyOf(listResp);
const sitemaps = Array.isArray(listBody.sitemap) ? listBody.sitemap : [];
const matched = sitemaps.find((s) => s && String(s.path || "").replace(/\/+$/, "") === sitemapUrl) || sitemaps[0] || null;
const webContents = matched && Array.isArray(matched.contents)
  ? (matched.contents.find((c) => c && c.type === "web") || matched.contents[0] || null)
  : null;

return [{ json: {
  ok: submitOutcome === "submitted" && listStatus >= 200 && listStatus < 300,
  sitemap_url: sitemapUrl,
  submit: {
    outcome: submitOutcome,
    http_status: submitStatus,
    note: submitNote,
    error: submitOutcome === "submitted" ? "" : submitErrMsg.slice(0, 240),
  },
  gsc_sitemap: matched ? {
    path: matched.path || sitemapUrl,
    last_submitted: matched.lastSubmitted || "",
    last_downloaded: matched.lastDownloaded || "",
    is_pending: matched.isPending === true,
    warnings: Number(matched.warnings || 0),
    errors: Number(matched.errors || 0),
    submitted_urls: webContents ? Number(webContents.submitted || 0) : null,
    indexed_urls: webContents ? Number(webContents.indexed || 0) : null,
  } : null,
  list_http_status: listStatus,
} }];
`;

export const PREPARE_GSC_INSPECT_REQUESTS_CODE = String.raw`
const input = $input.first()?.json || {};
const state = input.state || (typeof $ !== "undefined" ? ($("Parse GSC sync state").first()?.json?.state || {}) : {});
const now = new Date(input.now || Date.now());
const vnDateOf = (value) => {
  const d = new Date(value || 0);
  if (Number.isNaN(d.getTime())) return "";
  return new Date(d.getTime() + 7 * 3600000).toISOString().slice(0, 10);
};
const vnToday = vnDateOf(now);
const allPublished = (Array.isArray(state.receipts) ? state.receipts : []).filter((r) => r && r.status === "published");
const todayReceipts = allPublished.filter((r) => vnDateOf(r.completed_at || r.completedAt || r.updated_at || r.updatedAt) === vnToday);
const target = todayReceipts[0] || allPublished[0] || null;
if (!target || !Array.isArray(target.posts) || !target.posts.length) {
  return [{ json: { skipped: true, code: "no_published_urls_to_inspect", urls: [] } }];
}
const MAX_INSPECT_URLS = 10;
const requests = [];
for (const post of target.posts) {
  if (requests.length >= MAX_INSPECT_URLS) break;
  const locale = String(post.locale || "vi");
  const rawSlug = String(post.wordpress_slug || "");
  const baseSlug = locale === "vi" ? rawSlug : rawSlug.replace(new RegExp("-" + locale + "$"), "");
  const url = post.storefront_url || ("https://www.epicroastery.coffee/" + locale + "/news/" + baseSlug);
  if (!/^https:\/\//.test(url)) continue;
  requests.push({
    skipped: false,
    locale,
    url,
    candidate_id: target.candidate_id || "",
    publication_day: vnDateOf(target.completed_at || target.updated_at),
    inspect_body: {
      inspectionUrl: url,
      siteUrl: "sc-domain:epicroastery.coffee",
      languageCode: "vi-VN",
    },
  });
}
if (!requests.length) return [{ json: { skipped: true, code: "no_valid_urls_to_inspect", urls: [] } }];
return requests.map((req) => ({ json: req }));
`;

export const PARSE_GSC_INSPECT_CODE = String.raw`
const responses = $input.all().map((item) => item.json || {});
const reqs = typeof $ !== "undefined" ? ($("Prepare GSC inspect URLs").all().map((i) => i.json || {})) : [];
const sitemapSync = typeof $ !== "undefined" ? ($("Parse GSC sitemap sync (daily)").first()?.json || null) : null;
const results = responses.map((resp, idx) => {
  const req = reqs[idx] || {};
  const status = typeof resp.statusCode === "number" ? resp.statusCode : (typeof resp.status === "number" ? resp.status : (resp.inspectionResult ? 200 : 0));
  const body = resp.body && typeof resp.body === "object" ? resp.body : resp;
  const idxResult = body?.inspectionResult?.indexStatusResult || null;
  return {
    locale: req.locale || "",
    url: req.url || body?.inspectionResult?.inspectionResultLink || "",
    http_status: status,
    verdict: idxResult?.verdict || (status >= 200 && status < 300 ? "UNKNOWN" : "ERROR"),
    coverage_state: idxResult?.coverageState || "",
    indexing_state: idxResult?.indexingState || "",
    last_crawl_time: idxResult?.lastCrawlTime || "",
    google_canonical: idxResult?.googleCanonical || "",
    sitemaps: Array.isArray(idxResult?.sitemap) ? idxResult.sitemap : [],
    error: body?.error?.message || "",
  };
});
const indexedCount = results.filter((r) => r.verdict === "PASS").length;
const errorCount = results.filter((r) => r.verdict === "ERROR").length;
return [{ json: {
  status: errorCount === 0 ? "gsc_sync_completed" : "gsc_sync_partial_error",
  sitemap_sync: sitemapSync,
  inspected_count: results.length,
  indexed_count: indexedCount,
  pending_or_neutral_count: results.length - indexedCount - errorCount,
  error_count: errorCount,
  results,
} }];
`;
