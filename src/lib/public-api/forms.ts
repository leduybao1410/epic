import "server-only";
import {
  isSampleBrew,
  isSampleTaste,
  isWholesaleTopic,
  SAMPLE_BREW_LABELS_VI,
  SAMPLE_TASTE_LABELS_VI,
  WHOLESALE_TOPIC_LABELS_VI,
} from "@/lib/data";
import { DEFAULT_LOCALE, isSupportedLocale } from "@/i18n/paths";
import type { Locale } from "@/i18n/types";
import {
  SampleApiError,
  SampleConfigError,
  submitSampleRequest,
} from "@/lib/sample";
import {
  WholesaleApiError,
  WholesaleConfigError,
  submitWholesaleInquiry,
} from "@/lib/wholesale";
import {
  NewsletterApiError,
  NewsletterConfigError,
  submitNewsletterSubscription,
} from "@/lib/subscription";
import { PublicApiError } from "@/lib/public-api/core";
import { completeSubmission, releaseSubmission, reserveSubmission } from "@/lib/public-api/idempotency";

/**
 * Validation + submission for the three public write actions, shared by the
 * REST routes and MCP tools. These deliberately re-check every field even
 * though WordPress validates too — the public namespace is unauthenticated,
 * so bad input must be rejected at the edge with a clean 400 before it ever
 * reaches the WordPress install.
 */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_EMAIL_LENGTH = 191;
const MAX_FIELD_LENGTH = 255;
const MAX_DETAILS_LENGTH = 2000;
/** Vietnam mobile number: exactly 10 digits, starting with 0. */
const PHONE_RE = /^0\d{9}$/;

function str(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function resolveBodyLang(body: Record<string, unknown>, fallback: Locale): Locale {
  const raw = str(body.lang).toLowerCase();
  return isSupportedLocale(raw) ? raw : fallback;
}

/** Short, human-quotable acknowledgement id. Not a database key on the
 *  WordPress side — it identifies the API call, not the stored lead. */
export function makeReference(prefix: string): string {
  const time = Date.now().toString(36).toUpperCase();
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `${prefix}-${time}-${rand}`;
}

function assertLength(value: string, max: number, field: string): void {
  if (value.length > max) {
    throw new PublicApiError(400, "field_too_long", `\`${field}\` must be ${max} characters or fewer.`);
  }
}

export async function submitPublicSample(
  body: Record<string, unknown>,
  fallbackLang: Locale = DEFAULT_LOCALE,
): Promise<{ reference: string; lang: Locale }> {
  const lang = resolveBodyLang(body, fallbackLang);
  const name = str(body.name);
  const email = str(body.email).toLowerCase();
  const phone = str(body.phone).replace(/[\s.-]/g, "");
  const province = str(body.province);
  const ward = str(body.ward);
  const street = str(body.street);
  const taste = str(body.taste);
  const brew = str(body.brew);

  if (!name || !phone || !province || !ward || !street) {
    throw new PublicApiError(
      400,
      "missing_fields",
      "name, phone, province, ward and street are required.",
    );
  }
  if (!PHONE_RE.test(phone)) {
    throw new PublicApiError(
      400,
      "invalid_phone",
      "phone must be a valid Vietnam mobile number — 10 digits starting with 0.",
    );
  }
  if (email !== "" && (!EMAIL_RE.test(email) || email.length > MAX_EMAIL_LENGTH)) {
    throw new PublicApiError(400, "invalid_email", "email must be a valid email address.");
  }
  if (taste !== "" && !isSampleTaste(taste)) {
    throw new PublicApiError(
      400,
      "invalid_taste",
      "taste must be one of: robusta_natural, robusta_honey, arabica_vn.",
    );
  }
  if (brew !== "" && !isSampleBrew(brew)) {
    throw new PublicApiError(
      400,
      "invalid_brew",
      "brew must be one of: phin, espresso, coldbrew, pourover.",
    );
  }
  assertLength(name, MAX_FIELD_LENGTH, "name");
  assertLength(phone, MAX_FIELD_LENGTH, "phone");
  assertLength(province, MAX_FIELD_LENGTH, "province");
  assertLength(ward, MAX_FIELD_LENGTH, "ward");
  assertLength(street, MAX_FIELD_LENGTH, "street");

  const reference = makeReference("SMP");
  const reservation = await reserveSubmission("sample", { name, email, phone, province, ward, street, taste, brew }, reference);
  if (!reservation.created) return { reference: reservation.reference, lang };

  try {
    await submitSampleRequest({
      name,
      email,
      phone,
      province,
      ward,
      street,
      taste,
      tasteLabelVi: taste ? SAMPLE_TASTE_LABELS_VI[taste] : "",
      brew,
      brewLabelVi: brew ? SAMPLE_BREW_LABELS_VI[brew] : "",
      locale: lang,
    });
    await completeSubmission("sample", reservation.key, reference);
  } catch (err) {
    if (err instanceof SampleConfigError) await releaseSubmission("sample", reservation.key, reference).catch(() => undefined);
    throw mapFormError(err, "sample request");
  }

  return { reference, lang };
}

export async function submitPublicQuote(
  body: Record<string, unknown>,
  fallbackLang: Locale = DEFAULT_LOCALE,
): Promise<{ reference: string; lang: Locale }> {
  const lang = resolveBodyLang(body, fallbackLang);
  const businessName = str(body.businessName);
  const phone = str(body.phone);
  const contact = str(body.contact);
  const topic = str(body.topic);
  const details = str(body.details);

  if (!businessName || !phone || !contact) {
    throw new PublicApiError(
      400,
      "missing_fields",
      "businessName, phone and contact are required.",
    );
  }
  if (!isWholesaleTopic(topic)) {
    throw new PublicApiError(
      400,
      "invalid_topic",
      "topic must be one of: wholesale, oem, setup, other.",
    );
  }
  assertLength(businessName, MAX_DETAILS_LENGTH, "businessName");
  assertLength(phone, MAX_DETAILS_LENGTH, "phone");
  assertLength(contact, MAX_DETAILS_LENGTH, "contact");
  assertLength(details, MAX_DETAILS_LENGTH, "details");

  const reference = makeReference("QTE");
  const reservation = await reserveSubmission("quote", { businessName, contact, phone, topic, details }, reference);
  if (!reservation.created) return { reference: reservation.reference, lang };

  try {
    await submitWholesaleInquiry({
      businessName,
      phone,
      contact,
      topic,
      topicLabelVi: WHOLESALE_TOPIC_LABELS_VI[topic],
      details,
      locale: lang,
    });
    await completeSubmission("quote", reservation.key, reference);
  } catch (err) {
    if (err instanceof WholesaleConfigError) await releaseSubmission("quote", reservation.key, reference).catch(() => undefined);
    throw mapFormError(err, "quote request");
  }

  return { reference, lang };
}

export async function submitPublicNewsletter(
  body: Record<string, unknown>,
  fallbackLang: Locale = DEFAULT_LOCALE,
): Promise<{ lang: Locale; already: boolean }> {
  const lang = resolveBodyLang(body, fallbackLang);
  const email = str(body.email).toLowerCase();

  if (!email) {
    throw new PublicApiError(400, "missing_fields", "email is required.");
  }
  if (!EMAIL_RE.test(email) || email.length > MAX_EMAIL_LENGTH) {
    throw new PublicApiError(400, "invalid_email", "email must be a valid email address.");
  }

  const reference = makeReference("NWS");
  const reservation = await reserveSubmission("newsletter", { email }, reference);
  if (!reservation.created) return { lang, already: true };

  let already = false;
  try {
    const result = await submitNewsletterSubscription({ email, locale: lang });
    already = Boolean(result.already);
    await completeSubmission("newsletter", reservation.key, reference);
  } catch (err) {
    if (err instanceof NewsletterConfigError) await releaseSubmission("newsletter", reservation.key, reference).catch(() => undefined);
    throw mapFormError(err, "newsletter subscription");
  }

  return { lang, already };
}

function mapFormError(err: unknown, label: string): PublicApiError {
  if (
    err instanceof SampleConfigError ||
    err instanceof WholesaleConfigError ||
    err instanceof NewsletterConfigError
  ) {
    return new PublicApiError(
      503,
      "forms_unavailable",
      `The ${label} service is not configured right now.`,
    );
  }
  if (
    err instanceof SampleApiError ||
    err instanceof WholesaleApiError ||
    err instanceof NewsletterApiError
  ) {
    return new PublicApiError(
      502,
      "forms_upstream_error",
      `Could not submit your ${label} right now. Please try again shortly.`,
    );
  }
  return err instanceof PublicApiError
    ? err
    : new PublicApiError(500, "internal_error", "Internal server error.");
}
