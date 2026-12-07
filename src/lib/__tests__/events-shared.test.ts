import { describe, expect, it } from "vitest";
import {
  eventContentIsFallback,
  eventSeatLabel,
  formatEventSchedule,
  resolveEventContentLocale,
  type EventItem,
} from "../events-shared";

const labels = {
  unlimited: "No seat limit",
  remaining: (left: number, total: number) => `${left}/${total} seats left`,
  full: (total: number) => `Full (${total})`,
  waitlist: (count: number) => `${count} on the waitlist`,
};

function event(overrides: Partial<EventItem> = {}): EventItem {
  return {
    id: 1,
    slug: "cupping-night",
    state: "upcoming",
    starts_at: "2026-11-05T11:00:00Z",
    ends_at: "2026-11-05T14:00:00Z",
    title: "Cupping night",
    summary: "Taste the new crop",
    description: "<p>Hello</p>",
    location_name: "EPIC Roastery",
    location_address: "123 Street",
    map_url: "",
    cover_url: "https://admin.epicroastery.coffee/a.jpg",
    gallery: [],
    gallery_visible: false,
    gallery_count: 0,
    capacity: null,
    waitlist_enabled: false,
    registration_enabled: true,
    registration_closes_at: null,
    registration_open: true,
    stats: { capacity: null, confirmed: 0, waitlisted: 0, attended: 0, no_show: 0, cancelled: 0, taken: 0, remaining: null, total: 0 },
    questions: [],
    ...overrides,
  };
}

describe("event content locales", () => {
  it("only Vietnamese and English carry authored content; other locales fall back to English", () => {
    expect(resolveEventContentLocale("vi")).toBe("vi");
    expect(resolveEventContentLocale("en")).toBe("en");
    expect(resolveEventContentLocale("ja")).toBe("en");
    expect(resolveEventContentLocale("ru")).toBe("en");
    expect(resolveEventContentLocale("hi")).toBe("en");
    expect(resolveEventContentLocale("zh")).toBe("en");
    expect(resolveEventContentLocale("ko")).toBe("en");

    expect(eventContentIsFallback("vi")).toBe(false);
    expect(eventContentIsFallback("en")).toBe(false);
    expect(eventContentIsFallback("ko")).toBe(true);
  });
});

describe("formatEventSchedule", () => {
  it("formats a same-day window in Vietnam time", () => {
    expect(formatEventSchedule("2026-11-05T11:00:00Z", "2026-11-05T14:00:00Z", "vi")).toBe("18:00 – 21:00, 05/11/2026");
  });

  it("keeps both dates for a multi-day event", () => {
    expect(formatEventSchedule("2026-11-05T11:00:00Z", "2026-11-06T14:00:00Z", "en")).toBe("18:00 05/11/2026 – 21:00 06/11/2026");
  });

  it("returns an empty string for missing or invalid dates", () => {
    expect(formatEventSchedule("", "", "vi")).toBe("");
    expect(formatEventSchedule("nope", "also-nope", "vi")).toBe("");
  });

  it("falls back to a valid Intl locale for unsupported tags", () => {
    expect(formatEventSchedule("2026-11-05T11:00:00Z", "2026-11-05T14:00:00Z", "hi")).toContain("18:00");
  });
});

describe("eventSeatLabel", () => {
  it("says unlimited when the administrator left capacity blank", () => {
    expect(eventSeatLabel(event(), labels)).toBe("No seat limit");
  });

  it("counts remaining seats", () => {
    expect(eventSeatLabel(event({ capacity: 30, stats: { ...event().stats, capacity: 30, taken: 18, remaining: 12 } }), labels)).toBe("12/30 seats left");
  });

  it("reports a full event and its waitlist size", () => {
    expect(eventSeatLabel(event({ capacity: 30, stats: { ...event().stats, capacity: 30, taken: 30, remaining: 0, waitlisted: 4 } }), labels)).toBe("Full (30) · 4 on the waitlist");
  });
});
