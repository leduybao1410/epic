export const ATTRIBUTION_STORAGE_KEY = "epic.attribution.v1";
const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"] as const;

export type CampaignAttribution = Partial<Record<(typeof UTM_KEYS)[number], string>>;

export function sanitizeCampaignAttribution(value: unknown): CampaignAttribution {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const input = value as Record<string, unknown>;
  const result: CampaignAttribution = {};
  for (const key of UTM_KEYS) {
    const raw = input[key];
    if (typeof raw !== "string") continue;
    if (raw.length > 100) continue;
    const safe = raw.trim().replace(/[^\p{L}\p{N}_.:/+ -]/gu, "");
    if (safe) result[key] = safe;
  }
  return result;
}

export function readCampaignAttribution(): CampaignAttribution {
  if (typeof window === "undefined") return {};
  try {
    return sanitizeCampaignAttribution(JSON.parse(window.localStorage.getItem(ATTRIBUTION_STORAGE_KEY) ?? "{}"));
  } catch {
    return {};
  }
}

export function campaignAttributionMetaData(value: unknown): { key: string; value: string }[] {
  const attribution = sanitizeCampaignAttribution(value);
  const metadata = Object.entries(attribution).map(([key, entry]) => ({
    key: `_epic_${key}`,
    value: entry,
  }));
  if (attribution.utm_campaign === "coffee_month_2026") {
    metadata.push({ key: "_epic_campaign_id", value: "coffee_month_2026" });
  }
  return metadata;
}
