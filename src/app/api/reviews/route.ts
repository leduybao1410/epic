import { NextResponse } from "next/server";
import {
  submitProductReview,
  ReviewsConfigError,
  ReviewsApiError,
} from "@/lib/reviews";
import { verifyTurnstileForRequest } from "@/lib/turnstile";

type ReviewRequestBody = {
  productId?: unknown;
  author?: unknown;
  rating?: unknown;
  title?: unknown;
  content?: unknown;
  locale?: unknown;
  turnstileToken?: unknown;
};

const MAX_FIELD_LENGTH = 4000;
const MAX_AUTHOR_LENGTH = 255;
const MAX_TITLE_LENGTH = 255;

function isNonEmptyString(v: unknown, max: number): v is string {
  return typeof v === "string" && v.trim().length > 0 && v.trim().length <= max;
}

export async function POST(request: Request) {
  let body: ReviewRequestBody;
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

  const productId = Number(body?.productId);
  const author = String(body?.author ?? "").trim();
  const rating = Number(body?.rating);
  const title = String(body?.title ?? "").trim();
  const content = String(body?.content ?? "").trim();
  const locale = String(body?.locale ?? "").trim();

  if (!Number.isInteger(productId) || productId < 1) {
    return NextResponse.json({ error: "A valid productId is required" }, { status: 400 });
  }
  if (!isNonEmptyString(author, MAX_AUTHOR_LENGTH)) {
    return NextResponse.json({ error: "Your name is required" }, { status: 400 });
  }
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return NextResponse.json({ error: "Rating must be an integer between 1 and 5" }, { status: 400 });
  }
  if (!isNonEmptyString(content, MAX_FIELD_LENGTH)) {
    return NextResponse.json({ error: "Your review is required" }, { status: 400 });
  }
  if (title.length > MAX_TITLE_LENGTH || locale.length > 32) {
    return NextResponse.json({ error: "One or more fields are too long" }, { status: 400 });
  }

  try {
    await submitProductReview({
      productId,
      author,
      rating,
      title,
      content,
      locale,
    });
  } catch (err) {
    if (err instanceof ReviewsConfigError) {
      return NextResponse.json({ error: err.message }, { status: 500 });
    }
    if (err instanceof ReviewsApiError) {
      return NextResponse.json(
        { error: `Could not submit your review: ${err.message}` },
        { status: err.status === 403 ? 403 : 502 },
      );
    }
    throw err;
  }

  return NextResponse.json({ ok: true });
}
