import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { cookies } from "next/headers";
import {
  AuthConfigError,
  buildAuthorizeUrl,
  OAUTH_COOKIE_MAX_AGE_SECONDS,
  OAUTH_NEXT_COOKIE,
  OAUTH_STATE_COOKIE,
  OAUTH_VERIFIER_COOKIE,
  pkceChallenge,
  randomB64url,
  randomHex,
} from "@/lib/auth";
import { isSupportedLocale } from "@/i18n/paths";
/**
 * Starts Google sign-in: generates the one-time `state` + PKCE verifier,
 * stashes them (plus the post-login redirect target) in short-lived httpOnly
 * cookies, and 302s the browser to Google's authorization page.
 *
 * The `state` cookie is what defeats login-CSRF — the callback only mints a
 * session if the state it receives back matches the cookie, which only this
 * browser's server-side-set cookie can hold.
 */

function oauthCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: OAUTH_COOKIE_MAX_AGE_SECONDS,
  };
}

export async function GET(request: NextRequest) {
  // Post-login redirect target. Must be a same-site path (starts with a single
  // "/" — "//evil.com" and "https://..." are rejected) so a crafted ?next can
  // never turn the callback into an open redirect.
  const requestedNext = request.nextUrl.searchParams.get("next") ?? "/account";
  const next =
    requestedNext.startsWith("/") && !requestedNext.startsWith("//")
      ? requestedNext
      : "/account";

  // Localize the Google sign-in page itself (hl=), and default the redirect
  // target to the account page in the current locale.
  const localeParam = request.nextUrl.searchParams.get("locale");
  const hl = isSupportedLocale(localeParam) ? localeParam : undefined;
  const localizedNext =
    next === "/account" && isSupportedLocale(localeParam) ? `/${localeParam}/account` : next;

  let authorizeUrl: string;
  try {
    const state = randomHex(32);
    const verifier = randomB64url(32);
    const challenge = pkceChallenge(verifier);

    const store = await cookies();
    store.set(OAUTH_STATE_COOKIE, state, oauthCookieOptions());
    store.set(OAUTH_VERIFIER_COOKIE, verifier, oauthCookieOptions());
    store.set(OAUTH_NEXT_COOKIE, localizedNext, oauthCookieOptions());

    authorizeUrl = buildAuthorizeUrl({ state, codeChallenge: challenge, hl, origin: request.nextUrl.origin });
  } catch (err) {
    if (err instanceof AuthConfigError) {
      console.error("[auth/google] sign-in config error", err.message);
      return NextResponse.json({ error: "Sign-in is not configured." }, { status: 500 });
    }
    throw err;
  }

  return NextResponse.redirect(authorizeUrl);
}
