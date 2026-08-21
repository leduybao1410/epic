import { NextResponse } from "next/server";
import {
  submitNewsletterSubscription,
  NewsletterApiError,
  NewsletterConfigError,
} from "@/lib/subscription";
import { verifyTurnstileToken, TurnstileConfigError } from "@/lib/turnstile";

type SubscribeRequestBody = {
  email?: string;
  locale?: string;
  turnstileToken?: string;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_EMAIL_LENGTH = 191;

function isNonEmptyString(v: unknown): v is string {
  return typeof v === "string" && v.trim().length > 0;
}

function getClientIp(request: Request): string | null {
  const xff = request.headers.get("x-forwarded-for");
  return xff ? xff.split(",")[0].trim() : null;
}

export async function POST(request: Request) {
  let body: SubscribeRequestBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  // Block automated submissions first — Turnstile verification happens
  // before any email validation below so a bot never learns which fields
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

  const email = String(body?.email ?? "").trim().toLowerCase();
  const locale = String(body?.locale ?? "").trim();

  if (!isNonEmptyString(email)) {
    return NextResponse.json({ error: "Email is required" }, { status: 400 });
  }
  if (!EMAIL_RE.test(email) || email.length > MAX_EMAIL_LENGTH) {
    return NextResponse.json({ error: "A valid email is required" }, { status: 400 });
  }

  // Accept-Language isn't wired to a per-request locale anywhere else in
  // this app (locale comes from the /[lang]/ route segment, which isn't
  // available in a route handler without the client passing it) — the
  // client sends it explicitly (NewsletterSubscribe.tsx), falling back to
  // this header only when it's missing.
  const headerLocale = request.headers.get("accept-language")?.split(",")[0]?.trim() || "unknown";
  const resolvedLocale = locale || headerLocale;

  try {
    await submitNewsletterSubscription({
      email,
      locale: resolvedLocale,
    });
  } catch (err) {
    if (err instanceof NewsletterConfigError) {
      return NextResponse.json({ error: err.message }, { status: 500 });
    }
    if (err instanceof NewsletterApiError) {
      return NextResponse.json(
        { error: `Could not submit your subscription: ${err.message}` },
        { status: 502 },
      );
    }
    throw err;
  }

  return NextResponse.json({ ok: true });
}
