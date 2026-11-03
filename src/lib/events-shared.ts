/**
 * Client-safe event types and formatting shared by the server loader
 * (`src/lib/events.ts`), the public API and the page components.
 *
 * Event content is authored in Vietnamese and English only. Every other
 * storefront locale falls back to Vietnamese with `content_fallback: true`,
 * and those pages are noindexed so search engines do not see a duplicate of
 * the source language (same rule the journal uses).
 */
import type { Locale } from "@/i18n/types";

export const EVENT_CONTENT_LOCALES = ["vi", "en"] as const;
export type EventContentLocale = (typeof EVENT_CONTENT_LOCALES)[number];

export const EVENT_TIMEZONE = "Asia/Ho_Chi_Minh";

export type EventQuestionType = "short_text" | "long_text" | "single_choice" | "multi_choice";

export type EventQuestionOption = { value: string; label: string };

export type EventQuestion = {
  id: number;
  type: EventQuestionType;
  required: boolean;
  min_choices: number;
  max_choices: number;
  label: string;
  help_text: string;
  options: EventQuestionOption[];
};

export type EventGalleryItem = {
  id: number;
  url: string;
  thumb_url: string;
  caption: string;
};

export type EventStats = {
  capacity: number | null;
  confirmed: number;
  waitlisted: number;
  attended: number;
  no_show: number;
  cancelled: number;
  taken: number;
  remaining: number | null;
  total: number;
};

export type EventItem = {
  id: number;
  slug: string;
  state: "upcoming" | "ongoing" | "ended";
  starts_at: string;
  ends_at: string;
  title: string;
  summary: string;
  description: string;
  location_name: string;
  location_address: string;
  map_url: string;
  cover_url: string;
  gallery: EventGalleryItem[];
  gallery_visible: boolean;
  gallery_count: number;
  capacity: number | null;
  waitlist_enabled: boolean;
  registration_enabled: boolean;
  registration_closes_at: string | null;
  registration_open: boolean;
  stats: EventStats;
  questions: EventQuestion[];
  content_fallback?: boolean;
};

export type EventBundle = {
  version: string;
  lang: string;
  generated_at: string | null;
  items: EventItem[];
  upcoming_ids: number[];
  past_ids: number[];
  item_count: number;
  bytes?: number;
  truncated?: boolean;
};

export function resolveEventContentLocale(lang: string): EventContentLocale {
  return lang === "en" ? "en" : "vi";
}

/** True when this locale has no authored event content and renders the fallback. */
export function eventContentIsFallback(lang: string): boolean {
  return !EVENT_CONTENT_LOCALES.includes(lang as EventContentLocale);
}

/** "18:00 – 21:00, 05/11/2026" in Vietnam time. */
export function formatEventSchedule(startsAt: string, endsAt: string, locale: Locale | string): string {
  if (!startsAt || !endsAt) return "";
  const start = new Date(startsAt);
  const end = new Date(endsAt);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return "";
  const tag = locale === "en" ? "en-GB" : locale === "vi" ? "vi-VN" : `${locale}-${locale.toUpperCase()}`;
  let time: Intl.DateTimeFormat;
  let day: Intl.DateTimeFormat;
  try {
    time = new Intl.DateTimeFormat(tag, { timeZone: EVENT_TIMEZONE, hour: "2-digit", minute: "2-digit", hour12: false });
    day = new Intl.DateTimeFormat(tag, { timeZone: EVENT_TIMEZONE, day: "2-digit", month: "2-digit", year: "numeric" });
  } catch {
    time = new Intl.DateTimeFormat("en-GB", { timeZone: EVENT_TIMEZONE, hour: "2-digit", minute: "2-digit", hour12: false });
    day = new Intl.DateTimeFormat("en-GB", { timeZone: EVENT_TIMEZONE, day: "2-digit", month: "2-digit", year: "numeric" });
  }
  const sameDay = day.format(start) === day.format(end);
  return sameDay
    ? `${time.format(start)} – ${time.format(end)}, ${day.format(start)}`
    : `${time.format(start)} ${day.format(start)} – ${time.format(end)} ${day.format(end)}`;
}

/** Machine value for `Event.eventStatus` in JSON-LD. */
export function eventSchemaStatus(state: EventItem["state"]): string {
  if (state === "ended") return "https://schema.org/EventScheduled";
  return "https://schema.org/EventScheduled";
}

/** Seats wording used by the card and detail hero. */
export function eventSeatLabel(event: EventItem, labels: { unlimited: string; remaining: (left: number, total: number) => string; full: (total: number) => string; waitlist: (count: number) => string }): string {
  if (event.capacity === null || event.capacity === undefined) return labels.unlimited;
  const taken = event.stats?.taken ?? 0;
  const waitlisted = event.stats?.waitlisted ?? 0;
  const remaining = Math.max(0, event.capacity - taken);
  const base = remaining > 0 ? labels.remaining(remaining, event.capacity) : labels.full(event.capacity);
  return waitlisted > 0 ? `${base} · ${labels.waitlist(waitlisted)}` : base;
}
