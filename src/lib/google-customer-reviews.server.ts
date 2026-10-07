import "server-only";

import { SignJWT, jwtVerify } from "jose";
import type { NextResponse } from "next/server";
import { isGoogleCustomerReviewsEmail } from "@/lib/google-customer-reviews";

export const GOOGLE_CUSTOMER_REVIEWS_COOKIE = "epic_gcr_confirmation";
export const SEPAY_GCR_CONTEXT_COOKIE = "epic_gcr_sepay_context";
const GOOGLE_CUSTOMER_REVIEWS_PATH = "/api/google-customer-reviews";
const SEPAY_STATUS_PATH = "/api/sepay/status";
const GOOGLE_CUSTOMER_REVIEWS_AUDIENCE = "epic-google-customer-reviews";
const SEPAY_CONTEXT_AUDIENCE = "epic-google-customer-reviews-sepay";
const REVIEW_COOKIE_TTL_SECONDS = 7 * 24 * 60 * 60;
const SEPAY_CONTEXT_TTL_SECONDS = 48 * 60 * 60;

export type GoogleCustomerReviewsReceipt = {
  orderNumber: string;
  email: string;
  estimatedDeliveryDate: string;
  confirmedAt: string;
};

export type SepayGoogleCustomerReviewsContext = {
  orderId: string;
  email: string;
};

function signingKey(): Uint8Array | null {
  const secret = process.env.SESSION_SECRET;
  return secret ? new TextEncoder().encode(secret) : null;
}

function cookieOptions(path: string, maxAge: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path,
    maxAge,
  };
}

export async function setGoogleCustomerReviewsCookie(
  response: NextResponse,
  receipt: GoogleCustomerReviewsReceipt,
): Promise<void> {
  const key = signingKey();
  const confirmedAt = Date.parse(receipt.confirmedAt);
  const expiresAt = Math.floor(confirmedAt / 1000) + REVIEW_COOKIE_TTL_SECONDS;
  const maxAge = expiresAt - Math.floor(Date.now() / 1000);
  if (!key || !Number.isFinite(confirmedAt) || maxAge <= 0 || !isGoogleCustomerReviewsEmail(receipt.email)) {
    clearGoogleCustomerReviewsCookies(response);
    return;
  }

  const token = await new SignJWT({
    orderNumber: receipt.orderNumber,
    email: receipt.email.trim(),
    estimatedDeliveryDate: receipt.estimatedDeliveryDate,
    confirmedAt: receipt.confirmedAt,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setAudience(GOOGLE_CUSTOMER_REVIEWS_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(expiresAt)
    .sign(key);

  response.cookies.set(
    GOOGLE_CUSTOMER_REVIEWS_COOKIE,
    token,
    cookieOptions(GOOGLE_CUSTOMER_REVIEWS_PATH, maxAge),
  );
}

export async function setSepayGoogleCustomerReviewsContext(
  response: NextResponse,
  context: SepayGoogleCustomerReviewsContext,
  createdAt: number,
): Promise<void> {
  const key = signingKey();
  if (!key || !isGoogleCustomerReviewsEmail(context.email)) {
    response.cookies.set(SEPAY_GCR_CONTEXT_COOKIE, "", cookieOptions(SEPAY_STATUS_PATH, 0));
    return;
  }

  const token = await new SignJWT({ orderId: context.orderId, email: context.email.trim() })
    .setProtectedHeader({ alg: "HS256" })
    .setAudience(SEPAY_CONTEXT_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(Math.floor(createdAt / 1000) + SEPAY_CONTEXT_TTL_SECONDS)
    .sign(key);

  response.cookies.set(
    SEPAY_GCR_CONTEXT_COOKIE,
    token,
    cookieOptions(SEPAY_STATUS_PATH, SEPAY_CONTEXT_TTL_SECONDS),
  );
}

export async function readSepayGoogleCustomerReviewsContext(
  token: string | undefined,
  orderId: string,
): Promise<SepayGoogleCustomerReviewsContext | null> {
  const key = signingKey();
  if (!token || !key) return null;
  try {
    const { payload } = await jwtVerify(token, key, { audience: SEPAY_CONTEXT_AUDIENCE });
    if (payload.orderId !== orderId || !isGoogleCustomerReviewsEmail(payload.email)) return null;
    return { orderId, email: payload.email.trim() };
  } catch {
    return null;
  }
}

export async function readGoogleCustomerReviewsReceipt(
  token: string | undefined,
): Promise<GoogleCustomerReviewsReceipt | null> {
  const key = signingKey();
  if (!token || !key) return null;
  try {
    const { payload } = await jwtVerify(token, key, { audience: GOOGLE_CUSTOMER_REVIEWS_AUDIENCE });
    if (
      typeof payload.orderNumber !== "string" ||
      !payload.orderNumber ||
      !isGoogleCustomerReviewsEmail(payload.email) ||
      typeof payload.estimatedDeliveryDate !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(payload.estimatedDeliveryDate) ||
      typeof payload.confirmedAt !== "string" ||
      !Number.isFinite(Date.parse(payload.confirmedAt))
    ) return null;

    return {
      orderNumber: payload.orderNumber,
      email: payload.email.trim(),
      estimatedDeliveryDate: payload.estimatedDeliveryDate,
      confirmedAt: payload.confirmedAt,
    };
  } catch {
    return null;
  }
}

export function clearGoogleCustomerReviewsCookies(response: NextResponse): void {
  response.cookies.set(GOOGLE_CUSTOMER_REVIEWS_COOKIE, "", cookieOptions(GOOGLE_CUSTOMER_REVIEWS_PATH, 0));
  response.cookies.set(SEPAY_GCR_CONTEXT_COOKIE, "", cookieOptions(SEPAY_STATUS_PATH, 0));
}
