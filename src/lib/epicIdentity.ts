import "server-only";
import crypto from "node:crypto";

/**
 * Signs a short-lived identity assertion that the EPIC WordPress plugins verify
 * before they trust a `google_sub` / `email`.
 *
 * The EPIC plugins authenticate this site with a shared secret (`X-Epic-Secret`).
 * On its own that secret only proves "a request came from the site" — it does
 * not prove *who* the request is for, so anyone holding the secret could ask
 * for another customer's account. The `X-Epic-Identity` header fixes that: the
 * site signs the freshly-verified session identity with a *separate* secret,
 * and the plugin rejects the request unless the signature matches and is fresh.
 *
 * Configure `EPIC_IDENTITY_SECRET` to the same value on both sides (website env
 * + `EPIC_IDENTITY_SECRET` constant / `epic_identity_secret` option in WP). When
 * it is unset, no header is sent and the plugins fall back to legacy behaviour.
 */

const EPIC_IDENTITY_SECRET = process.env.EPIC_IDENTITY_SECRET;

export type EpicIdentity = { sub: string; email: string };

/** Returns a signed `payload.signature` assertion, or null when unconfigured. */
export function identityAssertion(identity: EpicIdentity): string | null {
  if (!EPIC_IDENTITY_SECRET) return null;
  const payload = Buffer.from(
    JSON.stringify({
      sub: identity.sub,
      email: identity.email,
      ts: Math.floor(Date.now() / 1000),
    }),
  ).toString("base64url");
  const signature = crypto
    .createHmac("sha256", EPIC_IDENTITY_SECRET)
    .update(payload)
    .digest("hex");
  return `${payload}.${signature}`;
}

/** Header object to spread into a fetch() call. Empty when unconfigured. */
export function identityHeader(identity: EpicIdentity): Record<string, string> {
  const assertion = identityAssertion(identity);
  return assertion ? { "X-Epic-Identity": assertion } : {};
}
