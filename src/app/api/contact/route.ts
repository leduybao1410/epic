import { NextResponse } from "next/server";
import {
  submitContactRequest,
  ContactApiError,
  ContactConfigError,
} from "@/lib/contact";
import { isHoChiMinhProvince } from "@/lib/data";
import { verifyTurnstileForRequest } from "@/lib/turnstile";

type ContactRequestBody = {
  name: string;
  email?: string;
  phone: string;
  directConsult?: boolean;
  province?: string;
  ward?: string;
  street?: string;
  message?: string;
  turnstileToken?: string;
};

function isNonEmptyString(v: unknown): v is string {
  return typeof v === "string" && v.trim().length > 0;
}

const MAX_FIELD_LENGTH = 255;
const MAX_MESSAGE_LENGTH = 2000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_EMAIL_LENGTH = 191;
/** Vietnam mobile number: exactly 10 digits, starting with 0. */
const PHONE_RE = /^0\d{9}$/;

export async function POST(request: Request) {
  let body: ContactRequestBody;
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
  const directConsult = body?.directConsult === true;
  const province = String(body?.province ?? "").trim();
  const ward = String(body?.ward ?? "").trim();
  const street = String(body?.street ?? "").trim();
  const message = String(body?.message ?? "").trim();

  // Name and phone are the only always-required fields; email is optional.
  if (!isNonEmptyString(name) || !isNonEmptyString(phone)) {
    return NextResponse.json(
      { error: "Name and phone number are required" },
      { status: 400 },
    );
  }
  if (!PHONE_RE.test(phone)) {
    return NextResponse.json(
      { error: "A valid phone number is required — 10 digits starting with 0" },
      { status: 400 },
    );
  }
  // Optional email is only validated when the caller actually sent one.
  if (email !== "" && (!EMAIL_RE.test(email) || email.length > MAX_EMAIL_LENGTH)) {
    return NextResponse.json({ error: "A valid email is required" }, { status: 400 });
  }

  // A direct (in-person) consultation is offered in Ho Chi Minh City only —
  // opting in makes the address mandatory and pins the province to HCMC.
  if (directConsult) {
    if (!isNonEmptyString(province) || !isNonEmptyString(ward) || !isNonEmptyString(street)) {
      return NextResponse.json(
        { error: "A direct consultation requires a full address in Ho Chi Minh City" },
        { status: 400 },
      );
    }
    if (!isHoChiMinhProvince(province)) {
      return NextResponse.json(
        { error: "Direct consultations are available in Ho Chi Minh City only" },
        { status: 400 },
      );
    }
  }

  if (
    name.length > MAX_FIELD_LENGTH ||
    phone.length > MAX_FIELD_LENGTH ||
    province.length > MAX_FIELD_LENGTH ||
    ward.length > MAX_FIELD_LENGTH ||
    street.length > MAX_FIELD_LENGTH ||
    message.length > MAX_MESSAGE_LENGTH
  ) {
    return NextResponse.json({ error: "One or more fields are too long" }, { status: 400 });
  }

  // Accept-Language isn't wired to a per-request locale anywhere else in
  // this app (locale comes from the /[lang]/ route segment, which isn't
  // available in a route handler without the client passing it) — "unknown"
  // is fine here since this is informational-only in the notification email.
  const locale = request.headers.get("accept-language")?.split(",")[0]?.trim() || "unknown";

  try {
    await submitContactRequest({
      name,
      email,
      phone,
      directConsult,
      // Drop any stray address values when the lead didn't opt into a direct
      // consultation, so the stored lead can't imply an address that wasn't
      // actually requested.
      province: directConsult ? province : "",
      ward: directConsult ? ward : "",
      street: directConsult ? street : "",
      message,
      locale,
    });
  } catch (err) {
    if (err instanceof ContactConfigError) {
      return NextResponse.json({ error: err.message }, { status: 500 });
    }
    if (err instanceof ContactApiError) {
      return NextResponse.json(
        { error: `Could not submit your request: ${err.message}` },
        { status: 502 },
      );
    }
    throw err;
  }

  return NextResponse.json({ ok: true });
}
