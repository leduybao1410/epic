import { NextResponse } from "next/server";
import {
  submitSampleRequest,
  SampleApiError,
  SampleConfigError,
} from "@/lib/sample";
import {
  isSampleTaste,
  isSampleBrew,
  SAMPLE_TASTE_LABELS_VI,
  SAMPLE_BREW_LABELS_VI,
} from "@/lib/data";
import { verifyTurnstileForRequest } from "@/lib/turnstile";

type SampleRequestBody = {
  name: string;
  email: string;
  phone: string;
  province: string;
  ward: string;
  street: string;
  taste: string;
  brew: string;
  turnstileToken?: string;
};

function isNonEmptyString(v: unknown): v is string {
  return typeof v === "string" && v.trim().length > 0;
}

const MAX_FIELD_LENGTH = 255;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_EMAIL_LENGTH = 191;
/** Vietnam mobile number: exactly 10 digits, starting with 0. */
const PHONE_RE = /^0\d{9}$/;

export async function POST(request: Request) {
  let body: SampleRequestBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  // Block automated submissions first — Turnstile verification happens
  // before any field validation below so a bot never learns which fields
  // are rejected.
  const gate = await verifyTurnstileForRequest(body?.turnstileToken, request);
  if (!gate.ok) {
    return gate.response;
  }

  const name = String(body?.name ?? "").trim();
  const email = String(body?.email ?? "").trim().toLowerCase();
  // Strip the separator characters people type between digit groups so
  // "0901 234 567" is accepted and stored as "0901234567".
  const phone = String(body?.phone ?? "").trim().replace(/[\s.-]/g, "");
  const province = String(body?.province ?? "").trim();
  const ward = String(body?.ward ?? "").trim();
  const street = String(body?.street ?? "").trim();
  const taste = String(body?.taste ?? "").trim();
  const brew = String(body?.brew ?? "").trim();

  // Required: name + a full delivery address (province/ward/street) + phone.
  // Email, taste and brew style are optional.
  if (
    !isNonEmptyString(name) ||
    !isNonEmptyString(phone) ||
    !isNonEmptyString(province) ||
    !isNonEmptyString(ward) ||
    !isNonEmptyString(street)
  ) {
    return NextResponse.json(
      { error: "Name, phone and delivery address are required" },
      { status: 400 },
    );
  }
  if (!PHONE_RE.test(phone)) {
    return NextResponse.json(
      { error: "A valid phone number is required — 10 digits starting with 0" },
      { status: 400 },
    );
  }
  // Optional fields are only validated when the caller actually sent them.
  if (email !== "" && (!EMAIL_RE.test(email) || email.length > MAX_EMAIL_LENGTH)) {
    return NextResponse.json({ error: "A valid email is required" }, { status: 400 });
  }
  if (taste !== "" && !isSampleTaste(taste)) {
    return NextResponse.json({ error: "A valid taste is required" }, { status: 400 });
  }
  if (brew !== "" && !isSampleBrew(brew)) {
    return NextResponse.json({ error: "A valid brew style is required" }, { status: 400 });
  }
  if (
    name.length > MAX_FIELD_LENGTH ||
    phone.length > MAX_FIELD_LENGTH ||
    province.length > MAX_FIELD_LENGTH ||
    ward.length > MAX_FIELD_LENGTH ||
    street.length > MAX_FIELD_LENGTH
  ) {
    return NextResponse.json({ error: "One or more fields are too long" }, { status: 400 });
  }

  // Accept-Language isn't wired to a per-request locale anywhere else in
  // this app (locale comes from the /[lang]/ route segment, which isn't
  // available in a route handler without the client passing it) — "unknown"
  // is fine here since this is informational-only in the notification email.
  const locale = request.headers.get("accept-language")?.split(",")[0]?.trim() || "unknown";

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
      locale,
    });
  } catch (err) {
    if (err instanceof SampleConfigError) {
      return NextResponse.json({ error: err.message }, { status: 500 });
    }
    if (err instanceof SampleApiError) {
      return NextResponse.json(
        { error: `Could not submit your sample request: ${err.message}` },
        { status: 502 },
      );
    }
    throw err;
  }

  return NextResponse.json({ ok: true });
}
