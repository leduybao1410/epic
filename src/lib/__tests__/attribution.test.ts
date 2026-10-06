import { describe, expect, it } from "vitest";
import { sanitizeCampaignAttribution } from "@/lib/attribution";

describe("campaign attribution", () => {
  it("keeps only bounded UTM values and drops unrelated or unsafe fields", () => {
    expect(sanitizeCampaignAttribution({
      utm_source: "instagram",
      utm_medium: "organic_social",
      utm_campaign: "coffee_month_2026",
      utm_content: "2026-10-06_story",
      email: "private@example.com",
      utm_term: "x".repeat(300),
    })).toEqual({
      utm_source: "instagram",
      utm_medium: "organic_social",
      utm_campaign: "coffee_month_2026",
      utm_content: "2026-10-06_story",
    });
  });
});
