import "server-only";
import { SignJWT, jwtVerify, createRemoteJWKSet } from "jose";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

/**
 * Hand-rolled Google OAuth 2.0 (authorization-code + PKCE) + JWT session, the
 * same zero-framework style as the rest of this site's integrations (SePay
 * HMAC, ViettelPost, the shared-secret plugin calls). Only external dependency is
 * `jose` for JWT signing/verification (including Google's RS256 JWKS).
 *
 * Flow:
 *   1. /api/auth/google         → generate state + PKCE verifier/challenge,
 *                                 store them in short-lived httpOnly cookies,
 *                                 302 to Google's auth endpoint.
 *   2. /api/auth/google/callback → verify state, exchange the code with the
 *                                 verifier, verify the Google ID token
 *                                 (iss/aud/exp + email_verified against the
 *                                 configured client id), upsert the account in
 *                                 the epic-account-linking plugin, then sign a
 *                                 JWT session cookie.
 *
 * Security invariants:
 *   - The ID token is the only source of identity — a client-supplied
 *     google_sub/email is never trusted (the plugin only ever sees the value
 *     from this verified token).
 *   - PKCE `code_verifier` never leaves the server; the `state` cookie guards
 *     against login-CSRF (an attacker can't start a login and have the
 *     callback mint a session in the victim's browser, because they can't set
 *     the victim's httpOnly state cookie).
 *   - The session cookie is httpOnly + SameSite=Lax (Secure in production).
 */

const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET;
const GOOGLE_REDIRECT_URI = process.env.GOOGLE_REDIRECT_URI;
const SESSION_SECRET = process.env.SESSION_SECRET;

export const SESSION_COOKIE = "epic_session";
export const OAUTH_STATE_COOKIE = "epic_oauth_state";
export const OAUTH_VERIFIER_COOKIE = "epic_oauth_verifier";
export const OAUTH_NEXT_COOKIE = "epic_oauth_next";

/** 30 days — a "stay signed in" session, matching what shoppers expect. */
export const SESSION_DURATION_SECONDS = 60 * 60 * 24 * 30;
/** How long the one-time OAuth handshake cookies live. */
export const OAUTH_COOKIE_MAX_AGE_SECONDS = 10 * 60;

export class AuthConfigError extends Error {}
export class OAuthError extends Error {}

/** Identity carried in the session, derived from a verified Google ID token. */
export type Session = {
  /** Google stable user id (`sub`). The session's primary key. */
  sub: string;
  email: string;
  name: string;
  picture: string | null;
  /** Epic account row id, set by the epic-account-linking plugin upsert at sign-in. */
  accountId: number | null;
  /** WooCommerce customer id created for the account, for signed-in checkouts. */
  wcCustomerId: number | null;
};

export type GoogleProfile = Pick<Session, "sub" | "email" | "name" | "picture">;

function requireConfig() {
  const missing = [
    !GOOGLE_CLIENT_ID && "GOOGLE_CLIENT_ID",
    !GOOGLE_CLIENT_SECRET && "GOOGLE_CLIENT_SECRET",
    !SESSION_SECRET && "SESSION_SECRET",
  ].filter(Boolean);
  if (missing.length) {
    throw new AuthConfigError(
      `${missing.join(" and ")} must be set (see .env.example) — Google sign-in has nothing to authenticate against.`,
    );
  }
  return {
    clientId: GOOGLE_CLIENT_ID!,
    clientSecret: GOOGLE_CLIENT_SECRET!,
    sessionKey: new TextEncoder().encode(SESSION_SECRET!),
  };
}

/** The OAuth redirect_uri Google must send the browser back to. */
export function getRedirectUri(origin?: string): string {
  if (GOOGLE_REDIRECT_URI) return GOOGLE_REDIRECT_URI;
  if (origin) return `${origin.replace(/\/$/, "")}/api/auth/google/callback`;
  throw new AuthConfigError(
    "GOOGLE_REDIRECT_URI must be set (or the request origin provided) — see .env.example.",
  );
}

// --- OAuth handshake ---

export function randomHex(bytes: number): string {
  return randomBytes(bytes).toString("hex");
}

export function randomB64url(bytes: number): string {
  return randomBytes(bytes).toString("base64url");
}

/** PKCE S256 challenge: base64url(SHA-256(verifier)). */
export function pkceChallenge(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}

/** Constant-time string comparison for the OAuth `state` check. */
export function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

/** Google's authorization-code URL. `hl` localizes the sign-in page itself. */
export function buildAuthorizeUrl(params: {
  state: string;
  codeChallenge: string;
  hl?: string;
  origin?: string;
}): string {
  const config = requireConfig();
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", getRedirectUri(params.origin));
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", params.state);
  url.searchParams.set("code_challenge", params.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("prompt", "select_account");
  if (params.hl) url.searchParams.set("hl", params.hl);
  return url.toString();
}

export type TokenResponse = {
  id_token: string;
  access_token: string;
  refresh_token?: string;
  expires_in: number;
};

/** Exchange the one-time authorization code for tokens, proving possession of
 *  the verifier (which only the browser that started the flow ever had). */
export async function exchangeCodeForTokens(
  code: string,
  verifier: string,
  origin?: string,
): Promise<TokenResponse> {
  const config = requireConfig();
  let res: Response;
  try {
    res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: config.clientId,
        client_secret: config.clientSecret,
        redirect_uri: getRedirectUri(origin),
        grant_type: "authorization_code",
        code_verifier: verifier,
      }),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown network error";
    throw new OAuthError(`Could not reach Google's token endpoint: ${message}`);
  }
  const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok || !json || typeof json.id_token !== "string") {
    const reason =
      json && typeof json.error_description === "string"
        ? json.error_description
        : json && typeof json.error === "string"
          ? json.error
          : `HTTP ${res.status}`;
    throw new OAuthError(`Google token exchange failed: ${reason}`);
  }
  return json as unknown as TokenResponse;
}

// --- ID token verification ---

let cachedKeySet: ReturnType<typeof createRemoteJWKSet> | null = null;

function googleJwks() {
  // Google rotates signing keys; jose re-fetches on cache miss and follows
  // Cache-Control. Lazy + cached across requests within a warm process.
  if (!cachedKeySet) {
    cachedKeySet = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
  }
  return cachedKeySet;
}

/**
 * Verify Google's ID token and extract the identity. Throws OAuthError on any
 * failure — never returns a half-trusted profile.
 */
export async function verifyIdToken(idToken: string): Promise<GoogleProfile> {
  const config = requireConfig();
  let payload: Record<string, unknown>;
  try {
    const result = await jwtVerify(idToken, googleJwks(), {
      issuer: ["accounts.google.com", "https://accounts.google.com"],
      audience: config.clientId,
    });
    payload = result.payload as Record<string, unknown>;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown verification error";
    throw new OAuthError(`Google ID token verification failed: ${message}`);
  }

  const sub = typeof payload.sub === "string" ? payload.sub : null;
  const email = typeof payload.email === "string" ? payload.email.toLowerCase() : null;
  if (!sub || !email) {
    throw new OAuthError("Google ID token is missing sub/email.");
  }
  if (payload.email_verified !== true) {
    throw new OAuthError("Google email is not verified — refusing to create an account.");
  }

  return {
    sub,
    email,
    name: typeof payload.name === "string" ? payload.name : "",
    picture: typeof payload.picture === "string" ? payload.picture : null,
  };
}

// --- Session JWT ---

export async function signSession(session: Session): Promise<string> {
  const config = requireConfig();
  return new SignJWT({
    // verifySession requires payload.email (not just `sub`) — keep every
    // field it reads in the signed payload so a signed session always
    // verifies back to itself.
    email: session.email,
    name: session.name,
    picture: session.picture,
    accountId: session.accountId,
    wcCustomerId: session.wcCustomerId,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(session.sub)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DURATION_SECONDS}s`)
    .sign(config.sessionKey);
}

export async function verifySession(token: string): Promise<Session | null> {
  const config = requireConfig();
  try {
    const { payload } = await jwtVerify(token, config.sessionKey, { algorithms: ["HS256"] });
    const sub = typeof payload.sub === "string" ? payload.sub : null;
    const email = typeof payload.email === "string" ? payload.email : null;
    if (!sub || !email) return null;
    return {
      sub,
      email,
      name: typeof payload.name === "string" ? payload.name : "",
      picture: typeof payload.picture === "string" ? payload.picture : null,
      accountId: typeof payload.accountId === "number" ? payload.accountId : null,
      wcCustomerId: typeof payload.wcCustomerId === "number" ? payload.wcCustomerId : null,
    };
  } catch {
    return null;
  }
}

/** Read + verify the session from the request cookies (Route Handlers / Server Components). */
export async function readSessionCookie(): Promise<Session | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return verifySession(token);
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_DURATION_SECONDS,
  };
}

export function oauthCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: OAUTH_COOKIE_MAX_AGE_SECONDS,
  };
}
