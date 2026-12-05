import "server-only";
import { observedFetch } from "@/lib/wordpress-traffic";
import type { Locale } from "@/i18n/types";
import { PublicApiError } from "@/lib/public-api/core";
import type { EventItem } from "@/lib/events-shared";

/**
 * Server-only client for the `epic-events` WordPress plugin's public routes.
 *
 * Auth is the same shared secret the guard and FAQ modules already use
 * (`EPIC_AGENT_SHARED_SECRET`) sent as `X-Epic-Secret`, so the registration
 * form needs no new deployment secret.
 *
 * The edge re-checks every field even though WordPress validates too: the
 * public namespace is unauthenticated, so bad input must fail fast with a
 * clean 400 before it reaches the store.
 */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_EMAIL_LENGTH = 191;
const PHONE_RE = /^0\d{9}$/;
const MAX_NAME = 200;
const MAX_NOTE = 1000;
const MAX_ANSWER_TEXT = 2000;
const MAX_ANSWERS = 40;

function requireConfig() {
  const root = process.env.WC_URL?.replace(/\/$/, "");
  const secret = process.env.EPIC_AGENT_SHARED_SECRET;
  if (!root || !secret) {
    throw new PublicApiError(503, "events_unavailable", "Event registration is temporarily unavailable.", 30);
  }
  return { root, secret };
}

export type EventRegistrationAnswer = {
  question_id: number;
  text?: string;
  options?: string[];
};

export type EventRegistrationResult = {
  code: string;
  status: "confirmed" | "waitlisted";
  waitlist_position: number;
  contact_channel: "email" | "phone";
  email_status: string;
};

export type EventRegistrationAlready = { status: "already_registered"; code: string };

export function normaliseEventPhone(value: unknown): string {
  let phone = String(value ?? "").trim().replace(/[\s.\-()]/g, "");
  if (phone.startsWith("+84")) phone = `0${phone.slice(3)}`;
  else if (phone.startsWith("84") && phone.length === 11) phone = `0${phone.slice(2)}`;
  return phone;
}

function str(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function normaliseAnswers(value: unknown): EventRegistrationAnswer[] {
  if (!Array.isArray(value)) return [];
  if (value.length > MAX_ANSWERS) {
    throw new PublicApiError(400, "too_many_answers", `At most ${MAX_ANSWERS} answers are accepted.`);
  }
  const answers: EventRegistrationAnswer[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const record = entry as Record<string, unknown>;
    const questionId = Number(record.question_id);
    if (!Number.isInteger(questionId) || questionId <= 0) continue;
    const text = str(record.text).slice(0, MAX_ANSWER_TEXT);
    const options = Array.isArray(record.options)
      ? record.options
          .filter((option): option is string => typeof option === "string" && option.trim().length > 0)
          .map((option) => option.trim().toLowerCase().slice(0, 64))
          .slice(0, 40)
      : [];
    if (!text && options.length === 0) continue;
    answers.push({ question_id: questionId, ...(text ? { text } : {}), ...(options.length ? { options } : {}) });
  }
  return answers;
}

export type EventRegistrationInput = {
  event: string;
  name: string;
  email?: string;
  phone?: string;
  note?: string;
  locale?: string;
  answers?: unknown;
};

/**
 * Submits a registration. Throws `PublicApiError` for anything the visitor
 * must fix; an already-registered contact is returned as a normal result so
 * the form can show the original code instead of an error.
 */
export async function submitEventRegistration(
  body: Record<string, unknown>,
  fallbackLang: Locale,
): Promise<EventRegistrationResult | EventRegistrationAlready> {
  const { root, secret } = requireConfig();

  const event = str(body.event);
  const name = str(body.name);
  const email = str(body.email).toLowerCase();
  const phone = normaliseEventPhone(body.phone);
  const note = str(body.note).slice(0, MAX_NOTE);
  const lang = str(body.lang) || str(body.locale) || fallbackLang;
  const locale = lang === "en" ? "en" : "vi";
  const answers = normaliseAnswers(body.answers);

  if (!event) throw new PublicApiError(400, "missing_event", "`event` is required.");
  if (!name) throw new PublicApiError(400, "missing_name", "Enter your name.");
  if (name.length > MAX_NAME) throw new PublicApiError(400, "field_too_long", `\`name\` must be ${MAX_NAME} characters or fewer.`);
  if (!email && !phone) throw new PublicApiError(400, "missing_contact", "Enter an email address or a phone number.");
  if (email && (!EMAIL_RE.test(email) || email.length > MAX_EMAIL_LENGTH)) {
    throw new PublicApiError(400, "invalid_email", "Enter a valid email address.");
  }
  if (phone && !PHONE_RE.test(phone)) {
    throw new PublicApiError(400, "invalid_phone", "Enter a 10-digit Vietnamese phone number.");
  }

  let response: Response;
  try {
    response = await observedFetch(`${root}/wp-json/epic-events/v1/registrations`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Epic-Secret": secret, Accept: "application/json" },
      body: JSON.stringify({
        event,
        name,
        email: email || null,
        phone: phone || null,
        note,
        locale,
        answers,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw new PublicApiError(503, "events_unavailable", "Event registration is temporarily unavailable.", 30);
  }

  const payload = (await response.json().catch(() => null)) as
    | { registration?: EventRegistrationResult; code?: string; message?: string; data?: { registration?: { code?: string; status?: string } } }
    | null;

  if (response.status === 409 && payload?.data?.registration?.code) {
    return { status: "already_registered", code: payload.data.registration.code };
  }
  if (!response.ok) {
    const code = typeof payload?.code === "string" ? payload.code : "registration_failed";
    const message = typeof payload?.message === "string" ? payload.message : "Registration could not be completed.";
    const status = response.status === 404 ? 404 : response.status === 410 ? 410 : response.status === 400 ? 400 : 503;
    throw new PublicApiError(status, code, message, status === 503 ? 30 : undefined);
  }
  if (!payload?.registration?.code) {
    throw new PublicApiError(502, "registration_failed", "Registration could not be confirmed.");
  }
  return payload.registration;
}

export type EventRegistrationLookup = {
  code: string;
  status: string;
  name: string;
  waitlist_position: number;
  event_slug: string;
  event_starts_at: string | null;
};

/** Self-service lookup: the code must be paired with the contact it was made with. */
export async function lookupEventRegistration(code: string, email: string, phone: string): Promise<EventRegistrationLookup | null> {
  const { root, secret } = requireConfig();
  const params = new URLSearchParams();
  if (email) params.set("email", email.toLowerCase());
  if (phone) params.set("phone", normaliseEventPhone(phone));
  if (!email && !phone) return null;
  try {
    const response = await observedFetch(`${root}/wp-json/epic-events/v1/registrations/${encodeURIComponent(code)}?${params.toString()}`, {
      headers: { "X-Epic-Secret": secret, Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return null;
    const payload = (await response.json().catch(() => null)) as { registration?: EventRegistrationLookup } | null;
    return payload?.registration ?? null;
  } catch {
    return null;
  }
}

/** List payload — summary only; the detail route carries the description and form. */
export function eventSummary(event: EventItem, lang: string) {
  return {
    slug: event.slug,
    title: event.title,
    summary: event.summary,
    state: event.state,
    starts_at: event.starts_at,
    ends_at: event.ends_at,
    location_name: event.location_name,
    location_address: event.location_address,
    cover_url: event.cover_url,
    registration_open: event.registration_open,
    capacity: event.capacity,
    remaining: event.stats?.remaining ?? null,
    gallery_count: event.gallery_count,
    url: `/${lang}/events/${event.slug}`,
  };
}

export function eventDetail(event: EventItem, lang: string) {
  return {
    ...eventSummary(event, lang),
    description: event.description,
    map_url: event.map_url,
    gallery: event.gallery_visible ? event.gallery.map((item) => ({ url: item.url, thumb_url: item.thumb_url, caption: item.caption })) : [],
    waitlist_enabled: event.waitlist_enabled,
    registration_closes_at: event.registration_closes_at,
    stats: event.stats,
    questions: event.questions.map((question) => ({
      id: question.id,
      type: question.type,
      required: question.required,
      min_choices: question.min_choices,
      max_choices: question.max_choices,
      label: question.label,
      help_text: question.help_text,
      options: question.options,
    })),
  };
}
