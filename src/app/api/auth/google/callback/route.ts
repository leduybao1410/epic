import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { cookies } from "next/headers";
import {
  exchangeCodeForTokens,
  getRedirectUri,
  OAUTH_NEXT_COOKIE,
  OAUTH_STATE_COOKIE,
  OAUTH_VERIFIER_COOKIE,
  safeEqual,
  SESSION_COOKIE,
  sessionCookieOptions,
  signSession,
  verifyIdToken,
  type Session,
} from "@/lib/auth";
import { AccountApiError, AccountApiConfigError, upsertAccount } from "@/lib/account";

/**
 * Google redirects the browser back here after the user consents. Steps:
 *   1. Verify `state` against the cookie (login-CSRF guard).
 *   2. Exchange the code for tokens using the PKCE verifier (only the browser
 *      that started the flow has it).
 *   3. Verify the Google ID token (iss/aud/exp/email_verified) — this is the
 *      ONLY trusted source of identity.
 *   4. Upsert the account in the epic-account-linking plugin (best-effort;
 *      a plugin outage must not strand an otherwise-valid Google login).
 *   5. Sign a JWT session cookie, clear the one-time OAuth cookies, and
 *      redirect to the post-login page.
 *
 * ALL cookie writes happen on the returned NextResponse (never the request
 * `cookies()` store) — mixing `cookies().set/delete` with `NextResponse.cookies`
 * in the same route is fragile and has dropped the session cookie in practice.
 *
 * Any failure redirects to /account/signin?error=… rather than erroring the
 * browser with a raw 500 — the customer should see a friendly "try again".
 */

function oauthClearCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: 0,
  };
}

function signinErrorRedirect(origin: string, error: string): NextResponse {
  const target = new URL(`/account/signin?error=${encodeURIComponent(error)}`, origin);
  const res = NextResponse.redirect(target);
  // Consume the one-time OAuth cookies on every exit path so a stale cookie
  // can never be reused for a later login.
  res.cookies.set(OAUTH_STATE_COOKIE, "", oauthClearCookieOptions());
  res.cookies.set(OAUTH_VERIFIER_COOKIE, "", oauthClearCookieOptions());
  res.cookies.set(OAUTH_NEXT_COOKIE, "", oauthClearCookieOptions());
  return res;
}

export async function GET(request: NextRequest) {
  // Behind Vibehost, the request URL can carry the container's bind address.
  const origin = new URL(getRedirectUri(request.nextUrl.origin)).origin;
  const params = request.nextUrl.searchParams;
  const code = params.get("code");
  const state = params.get("state");

  const store = await cookies();
  const storedState = store.get(OAUTH_STATE_COOKIE)?.value;
  const verifier = store.get(OAUTH_VERIFIER_COOKIE)?.value;
  const next = store.get(OAUTH_NEXT_COOKIE)?.value ?? "/account";

  if (params.get("error") || !code || !state || !storedState || !verifier) {
    return signinErrorRedirect(origin, "cancelled");
  }
  if (safeEqual(state, storedState) === false) {
    return signinErrorRedirect(origin, "cancelled");
  }

  let idToken: string;
  try {
    const tokens = await exchangeCodeForTokens(code, verifier, request.nextUrl.origin);
    idToken = tokens.id_token;
  } catch {
    return signinErrorRedirect(origin, "token");
  }

  let profile: { sub: string; email: string; name: string; picture: string | null };
  try {
    profile = await verifyIdToken(idToken);
  } catch {
    return signinErrorRedirect(origin, "invalid");
  }

  // Upsert the account + auto-link orders. Best-effort: if the plugin is
  // unreachable/misconfigured the login still succeeds (the session carries
  // the Google identity), and the account area surfaces the plugin error on
  // its own API calls.
  let accountId: number | null = null;
  let wcCustomerId: number | null = null;
  try {
    const account = await upsertAccount(profile);
    accountId = account.account_id;
    wcCustomerId = account.wc_customer_id || null;
  } catch (err) {
    if (err instanceof AccountApiConfigError || err instanceof AccountApiError) {
      console.error("[auth/google/callback] account upsert failed (continuing login)", err.message);
    } else {
      throw err;
    }
  }

  const session: Session = {
    sub: profile.sub,
    email: profile.email,
    name: profile.name,
    picture: profile.picture,
    accountId,
    wcCustomerId,
  };

  const token = await signSession(session);

  const target = URL.parse(next, origin);
  const res = NextResponse.redirect(
    target?.origin === origin ? target : new URL("/account", origin),
  );
  res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions());
  res.cookies.set(OAUTH_STATE_COOKIE, "", oauthClearCookieOptions());
  res.cookies.set(OAUTH_VERIFIER_COOKIE, "", oauthClearCookieOptions());
  res.cookies.set(OAUTH_NEXT_COOKIE, "", oauthClearCookieOptions());
  return res;
}
