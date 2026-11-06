#!/usr/bin/env node
/**
 * Checks the Meta credentials the publisher needs, before you trust them.
 *
 * Paste a token into `Product/website/.env` and run:
 *
 *   node scripts/social-posts/check-meta.mjs
 *
 * It answers four questions: whose token is this, when does it expire, which
 * scopes does it carry, and which Page / Instagram account does it reach. A
 * token that cannot post is worse than no token, because the failure only
 * shows up at publish time.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../..");
const GRAPH = "https://graph.facebook.com/v21.0";

const REQUIRED_SCOPES = [
  "pages_show_list",
  "pages_read_engagement",
  "pages_manage_posts",
  "instagram_basic",
  "instagram_content_publish",
];

function loadEnv(file) {
  if (!fs.existsSync(file)) return;
  for (const raw of fs.readFileSync(file, "utf8").split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq < 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

async function get(pathname, params) {
  const url = new URL(`${GRAPH}${pathname}`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  const response = await fetch(url);
  const data = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, data };
}

async function main() {
  loadEnv(path.join(repoRoot, ".env"));

  const token = process.env.META_PAGE_ACCESS_TOKEN;
  const pageId = process.env.FB_PAGE_ID;
  const igUserId = process.env.IG_USER_ID;

  if (!token) {
    console.log(`
META_PAGE_ACCESS_TOKEN is not set.

Recommended — a System User token that never expires:
  1. business.facebook.com → Settings → Users → System users → Add
  2. Assign assets: the Page (manage) and the Instagram account
  3. Generate new token → pick the app → scopes:
     ${REQUIRED_SCOPES.join(", ")}
  4. Paste it into Product/website/.env as META_PAGE_ACCESS_TOKEN

Quick alternative — Graph API Explorer (expires, fine for a test):
  developers.facebook.com/tools/explorer → pick the app → add the same
  scopes → Generate Access Token → then GET /me/accounts and copy the
  Page's access_token (that is the Page token, not the user token).

FB_PAGE_ID and IG_USER_ID are printed by this script once the token works.
`);
    process.exit(1);
  }

  console.log("token     set");

  const me = await get("/me", { fields: "id,name", access_token: token });
  if (!me.ok) {
    console.error(`token     rejected (${me.status}): ${me.data.error?.message ?? "unknown"}`);
    process.exit(1);
  }
  console.log(`identity  ${me.data.name ?? "?"} (${me.data.id ?? "?"})`);

  const debug = await get("/debug_token", { input_token: token, access_token: token });
  if (debug.ok && debug.data.data) {
    const info = debug.data.data;
    const expires = info.expires_at === 0
      ? "never"
      : new Date(info.expires_at * 1000).toISOString();
    console.log(`expires   ${expires}`);
    const scopes = info.scopes ?? [];
    const missing = REQUIRED_SCOPES.filter((scope) => !scopes.includes(scope));
    console.log(`scopes    ${scopes.length ? scopes.join(", ") : "none reported"}`);
    if (missing.length) console.log(`missing   ${missing.join(", ")}`);
  } else {
    console.log("expires   unknown (debug_token not available for this token type)");
  }

  if (pageId) {
    const page = await get(`/${pageId}`, {
      fields: "name,instagram_business_account{id,username}",
      access_token: token,
    });
    if (page.ok) {
      console.log(`page      ${page.data.name} (${pageId})`);
      const ig = page.data.instagram_business_account;
      console.log(
        ig
          ? `instagram @${ig.username ?? "?"} (${ig.id})${igUserId && igUserId !== ig.id ? ` — .env says ${igUserId}` : ""}`
          : "instagram no business account linked to this Page",
      );
    } else {
      console.log(`page      unreachable (${page.status}): ${page.data.error?.message ?? "unknown"}`);
    }
  } else {
    const accounts = await get("/me/accounts", { fields: "id,name", access_token: token });
    const pages = accounts.ok ? accounts.data.data ?? [] : [];
    console.log(
      pages.length
        ? `pages     ${pages.map((p) => `${p.name} (${p.id})`).join(", ")}`
        : "pages     none returned — set FB_PAGE_ID manually",
    );
    if (pages.length === 1) {
      console.log(`\nSet FB_PAGE_ID=${pages[0].id} in .env`);
    }
  }

  console.log("\nIf everything above looks right, the publisher can post.");
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
