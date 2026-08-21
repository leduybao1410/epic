import { NextResponse } from "next/server";
import {
  submitWholesaleInquiry,
  WholesaleApiError,
  WholesaleConfigError,
} from "@/lib/wholesale";
import {
  isWholesaleTopic,
  WHOLESALE_TOPIC_LABELS_VI,
} from "@/lib/data";
import { verifyTurnstileToken, TurnstileConfigError } from "@/lib/turnstile";

type WholesaleRequestBody = {
  businessName: string;
  phone: string;
  contact: string;
  topic: string;
  details?: string;
  turnstileToken?: string;
};

function isNonEmptyString(v: unknown): v is string {
  return typeof v === "string" && v.trim().length > 0;
}

function getClientIp(request: Request): string | null {
  const xff = request.headers.get("x-forwarded-for");
  return xff ? xff.split(",")[0].trim() : null;
}

const MAX_FIELD_LENGTH = 2000;

export async function POST(request: Request) {
  let body: WholesaleRequestBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  // Block automated submissions first — Turnstile verification happens
  // before any field validation below so a bot never learns which fields
  // are rejected.
  let captchaOk: boolean;
  try {
    captchaOk = await verifyTurnstileToken(
      String(body?.turnstileToken ?? ""),
      getClientIp(request),
    );
  } catch (err) {
    if (err instanceof TurnstileConfigError) {
      return NextResponse.json({ error: err.message }, { status: 500 });
    }
    throw err;
  }
  if (!captchaOk) {
    return NextResponse.json(
      { error: "Captcha verification failed. Please try again." },
      { status: 400 },
    );
  }

  const businessName = String(body?.businessName ?? "").trim();
  const phone = String(body?.phone ?? "").trim();
  const contact = String(body?.contact ?? "").trim();
  const topic = String(body?.topic ?? "").trim();
  const details = String(body?.details ?? "").trim();

  if (!isNonEmptyString(businessName) || !isNonEmptyString(phone) || !isNonEmptyString(contact)) {
    return NextResponse.json({ error: "Business name, phone and contact are required" }, { status: 400 });
  }
  if (!isWholesaleTopic(topic)) {
    return NextResponse.json({ error: "A valid topic is required" }, { status: 400 });
  }
  if (
    businessName.length > MAX_FIELD_LENGTH ||
    phone.length > MAX_FIELD_LENGTH ||
    contact.length > MAX_FIELD_LENGTH ||
    details.length > MAX_FIELD_LENGTH
  ) {
    return NextResponse.json({ error: "One or more fields are too long" }, { status: 400 });
  }

  // Accept-Language isn't wired to a per-request locale anywhere else in
  // this app (locale comes from the /[lang]/ route segment, which isn't
  // available in a route handler without the client passing it) — "unknown"
  // is fine here since this is informational-only in the notification email.
  const locale = request.headers.get("accept-language")?.split(",")[0]?.trim() || "unknown";

  try {
    await submitWholesaleInquiry({
      businessName,
      phone,
      contact,
      topic,
      topicLabelVi: WHOLESALE_TOPIC_LABELS_VI[topic],
      details,
      locale,
    });
  } catch (err) {
    if (err instanceof WholesaleConfigError) {
      return NextResponse.json({ error: err.message }, { status: 500 });
    }
    if (err instanceof WholesaleApiError) {
      return NextResponse.json(
        { error: `Could not submit your inquiry: ${err.message}` },
        { status: 502 },
      );
    }
    throw err;
  }

  return NextResponse.json({ ok: true });
}
