#!/usr/bin/env node
/**
 * Turns a Graph API Explorer user token into the three values the publisher
 * needs: a Page token, FB_PAGE_ID and IG_USER_ID.
 *
 * The Explorer hands you a *user* token. Posting to a Page needs a *Page*
 * token, and Instagram needs the business account id behind that Page. Doing
 * that by hand is three requests and a copy-paste mistake waiting to happen.
 *
 * Usage:
 *   # 1. Save the token from the Explorer into a file (never paste it in chat)
 *   pbpaste > /tmp/fb-user-token.txt
 *
 *   # 2. Exchange it (add app id/secret to get a non-expiring Page token)
 *   node scripts/social-posts/get-token.mjs --token-file /tmp/fb-user-token.txt
 *   node scripts/social-posts/get-token.mjs --token-file /tmp/fb-user-token.txt \
 *     --app-id 123 --app-secret abc --write
 *
 * `--write` updates Product/website/.env in place; without it the values are
 * only printed.
 *
 * A Page token derived from a short-lived user token dies in about an hour.
 * Pass --app-id/--app-secret to exchange the user token for a long-lived one
 * first; the Page tokens fetched afterwards do not expire.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../..");
const envFile = path.join(repoRoot, ".env");
const GRAPH = "https://graph.facebook.com/v21.0";

function parseArgs(argv) {
  const args = { token: null, tokenFile: null, appId: null, appSecret: null, page: null, write: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--token") args.token = argv[++i];
    else if (arg === "--token-file") args.tokenFile = argv[++i];
    else if (arg === "--app-id") args.appId = argv[++i];
    else if (arg === "--app-secret") args.appSecret = argv[++i];
    else if (arg === "--page") args.page = argv[++i];
    else if (arg === "--write") args.write = true;
    else throw new Error(`Unknown argument "${arg}"`);
  }
  return args;
}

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
  if (!response.ok) {
    throw new Error(`Graph ${pathname} failed (${response.status}): ${data.error?.message ?? "unknown"}`);
  }
  return data;
}

function upsertEnv(text, key, value) {
  const line = `${key}=${value}`;
  const pattern = new RegExp(`^${key}=.*$`, "m");
  if (pattern.test(text)) return text.replace(pattern, line);
  return `${text.replace(/\n*$/, "\n")}${line}\n`;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  loadEnv(envFile);

  let token = args.token ?? process.env.META_USER_TOKEN ?? null;
  if (!token && args.tokenFile) {
    token = fs.readFileSync(args.tokenFile, "utf8").trim();
  }
  if (!token) {
    console.error(`No user token.

In developers.facebook.com/tools/explorer:
  1. pick the app, add permissions:
     pages_show_list, pages_read_engagement, pages_manage_posts,
     instagram_basic, instagram_content_publish
  2. Generate Access Token, log in, approve
  3. copy the token and save it to a file:  pbpaste > /tmp/fb-user-token.txt

Then re-run with --token-file /tmp/fb-user-token.txt`);
    process.exit(1);
  }

  const me = await get("/me", { fields: "id,name", access_token: token });
  console.log(`user      ${me.name} (${me.id})`);

  let userToken = token;
  const appId = args.appId ?? process.env.FB_APP_ID;
  const appSecret = args.appSecret ?? process.env.FB_APP_SECRET;
  let longLived = false;

  if (appId && appSecret) {
    const exchange = await get("/oauth/access_token", {
      grant_type: "fb_exchange_token",
      client_id: appId,
      client_secret: appSecret,
      fb_exchange_token: token,
    });
    userToken = exchange.access_token;
    longLived = true;
    const days = exchange.expires_in ? Math.round(exchange.expires_in / 86400) : null;
    console.log(`exchange  long-lived user token${days ? ` (~${days} days)` : ""}`);
  } else {
    console.log("exchange  skipped — no --app-id/--app-secret, Page token will expire in ~1h");
  }

  const accounts = await get("/me/accounts", {
    fields: "id,name,access_token",
    access_token: userToken,
  });
  const pages = accounts.data ?? [];
  if (!pages.length) {
    throw new Error("This account manages no Pages, or the token lacks pages_show_list.");
  }

  const page = args.page
    ? pages.find((entry) => entry.id === args.page || entry.name.toLowerCase().includes(args.page.toLowerCase()))
    : pages.length === 1
      ? pages[0]
      : null;

  if (!page) {
    console.log("\nPages on this token:");
    for (const entry of pages) console.log(`  ${entry.id}  ${entry.name}`);
    console.log("\nRe-run with --page <id or name>.");
    process.exit(1);
  }

  const pageToken = page.access_token;
  console.log(`page      ${page.name} (${page.id})`);

  const detail = await get(`/${page.id}`, {
    fields: "instagram_business_account{id,username}",
    access_token: pageToken,
  });
  const ig = detail.instagram_business_account;
  console.log(
    ig
      ? `instagram @${ig.username ?? "?"} (${ig.id})`
      : "instagram no business account linked to this Page",
  );

  const values = {
    META_PAGE_ACCESS_TOKEN: pageToken,
    FB_PAGE_ID: page.id,
    ...(ig ? { IG_USER_ID: ig.id } : {}),
  };

  console.log("\nAdd to Product/website/.env:\n");
  for (const [key, value] of Object.entries(values)) {
    console.log(`${key}=${value}`);
  }

  if (args.write) {
    let text = fs.existsSync(envFile) ? fs.readFileSync(envFile, "utf8") : "";
    for (const [key, value] of Object.entries(values)) text = upsertEnv(text, key, value);
    if (longLived && appId && appSecret) {
      text = upsertEnv(text, "FB_APP_ID", appId);
      text = upsertEnv(text, "FB_APP_SECRET", appSecret);
    }
    fs.writeFileSync(envFile, text, "utf8");
    console.log(`\nWritten to ${path.relative(repoRoot, envFile)}`);
  }

  if (!longLived) {
    console.log("\nHeads-up: this Page token expires in about an hour. For a lasting one,");
    console.log("re-run with --app-id and --app-secret from the app dashboard.");
  }
}

main().catch((error) => {
  console.error(`\n${error.message}`);
  process.exit(1);
});
