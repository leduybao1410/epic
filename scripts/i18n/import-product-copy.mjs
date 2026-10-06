#!/usr/bin/env node

/**
 * Import current seven-locale product copy into WooCommerce product metadata.
 * Safe by default: this script only writes when invoked with --apply. Existing
 * WordPress values win field-by-field, so repeated runs preserve newer copy.
 */

import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const locales = ["vi", "en", "ru", "hi", "zh", "ko", "ja"];
const fields = ["name", "notes", "excerpt", "description"];
const metaPrefix = "_epic_product_copy_";
const apply = process.argv.includes("--apply");

function fail(message) {
  console.error(message);
  process.exit(1);
}

const mcpUrl = process.env.EPIC_WP_MCP_URL;
const username = process.env.EPIC_WP_MCP_USERNAME;
const password = process.env.EPIC_WP_MCP_PASSWORD;
if (!mcpUrl || !username || !password) {
  fail("Set EPIC_WP_MCP_URL, EPIC_WP_MCP_USERNAME and EPIC_WP_MCP_PASSWORD in the local environment.");
}

let siteOrigin;
try {
  siteOrigin = new URL(mcpUrl).origin;
} catch {
  fail("EPIC_WP_MCP_URL must be a valid HTTPS URL.");
}
if (!siteOrigin.startsWith("https://")) fail("The authenticated WordPress connection must use HTTPS.");

const api = `${siteOrigin}/wp-json/wc/v3/products`;

const tempDir = await mkdtemp(path.join(tmpdir(), "epic-product-copy-"));
const curlConfig = path.join(tempDir, "curl.conf");
const responseHeaders = path.join(tempDir, "headers.txt");
await writeFile(curlConfig, `user = ${JSON.stringify(`${username}:${password}`)}\n--basic\nheader = "Accept: application/json"\n`, { mode: 0o600 });

function curl(args) {
  return new Promise((resolve, reject) => {
    const child = spawn("curl", ["--silent", "--show-error", "--config", curlConfig, "--dump-header", responseHeaders, "--output", "-", "--write-out", "\nEPIC_HTTP_STATUS:%{http_code}", ...args], { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    child.stdout.setEncoding("utf8").on("data", (chunk) => { stdout += chunk; });
    child.stderr.resume();
    child.on("error", reject);
    child.on("close", async (code) => {
      const marker = "\nEPIC_HTTP_STATUS:";
      const position = stdout.lastIndexOf(marker);
      const status = position >= 0 ? Number(stdout.slice(position + marker.length).trim()) : 0;
      const body = position >= 0 ? stdout.slice(0, position) : stdout;
      if (code !== 0 || !Number.isInteger(status) || status < 200 || status >= 300) {
        const message = status === 401 || status === 403
          ? "WordPress rejected the Application Password or product permissions."
          : status
            ? `WooCommerce REST API returned HTTP ${status}.`
            : "curl could not complete the WooCommerce request.";
        reject(new Error(message));
        return;
      }
      resolve({ body, headers: await readFile(responseHeaders, "utf8") });
    });
  });
}

async function request(url, options = {}) {
  const args = ["--url", url];
  if (options.method) args.push("--request", options.method);
  if (options.body) args.push("--header", "Content-Type: application/json", "--data-binary", options.body);
  const result = await curl(args);
  return {
    headers: { get: (name) => {
      const expression = new RegExp(`^${name}:\\s*(.+)$`, "gim");
      const matches = [...result.headers.matchAll(expression)];
      return matches.at(-1)?.[1]?.trim() ?? null;
    } },
    json: async () => JSON.parse(result.body),
  };
}

async function readAllProducts() {
  const products = [];
  for (let page = 1; page <= 1000; page += 1) {
    const response = await request(`${api}?per_page=100&page=${page}`);
    const totalPages = Number(response.headers.get("x-wp-totalpages"));
    if (!Number.isInteger(totalPages) || totalPages < 1 || page > totalPages) {
      throw new Error("WooCommerce returned invalid pagination metadata; refusing a partial import.");
    }
    const batch = await response.json();
    if (!Array.isArray(batch)) throw new Error(`WooCommerce page ${page} did not contain a product list.`);
    products.push(...batch);
    if (page >= totalPages) return products;
  }
  throw new Error("WooCommerce product pagination exceeded 1,000 pages.");
}

async function readDictionary(locale) {
  const file = path.join(root, "src", "locales", `${locale}.json`);
  return JSON.parse(await readFile(file, "utf8"));
}

function sourceCopy(dictionaries, slug, locale) {
  const copy = dictionaries[locale]?.products?.[slug];
  if (!copy || typeof copy !== "object" || Array.isArray(copy)) return {};
  return Object.fromEntries(fields
    .filter((field) => typeof copy[field] === "string")
    .map((field) => [field, copy[field]]));
}

function currentCopy(product, locale) {
  const meta = (product.meta_data ?? []).find((entry) => entry.key === `${metaPrefix}${locale}`);
  return meta?.value && typeof meta.value === "object" && !Array.isArray(meta.value) ? meta.value : {};
}

function planProduct(product, dictionaries) {
  const localeValues = {};
  const changes = [];
  for (const locale of locales) {
    const source = sourceCopy(dictionaries, product.slug, locale);
    const existing = currentCopy(product, locale);
    const merged = { ...existing };
    let localeChanged = false;
    for (const [field, value] of Object.entries(source)) {
      if (!Object.hasOwn(existing, field)) {
        merged[field] = value;
        changes.push(`${locale}.${field}`);
        localeChanged = true;
      }
    }
    if (localeChanged) localeValues[locale] = merged;
  }
  return { localeValues, changes };
}

async function saveProduct(product, localeValues) {
  const meta = [];
  for (const [locale, value] of Object.entries(localeValues)) {
    const key = `${metaPrefix}${locale}`;
    const existing = (product.meta_data ?? []).find((entry) => entry.key === key);
    meta.push({ ...(existing?.id ? { id: existing.id } : {}), key, value });
  }
  const response = await request(`${api}/${product.id}`, {
    method: "PUT",
    body: JSON.stringify({ meta_data: meta }),
  });
  return response.json();
}

async function main() {
  const dictionaries = Object.fromEntries(await Promise.all(locales.map(async (locale) => [locale, await readDictionary(locale)])));
  const products = await readAllProducts();
  const bySlug = new Map(products.map((product) => [product.slug, product]));
  const sourceSlugs = new Set(locales.flatMap((locale) => Object.keys(dictionaries[locale]?.products ?? {})));
  const unmatched = [...sourceSlugs].filter((slug) => !bySlug.has(slug)).sort();
  const plans = [...sourceSlugs].sort().flatMap((slug) => {
    const product = bySlug.get(slug);
    if (!product) return [];
    const plan = planProduct(product, dictionaries);
    return plan.changes.length ? [{ product, ...plan }] : [];
  });

  console.log(`${apply ? "Applying" : "Dry run"}: ${plans.length} products need copy metadata changes.`);
  for (const plan of plans) {
    console.log(`${plan.product.slug}: ${plan.changes.join(", ")}`);
  }
  console.log(`Unmatched source slugs (${unmatched.length}): ${unmatched.join(", ") || "none"}`);
  if (!apply) {
    console.log("No changes written. Re-run with --apply to import missing translation fields.");
    return;
  }

  for (const plan of plans) {
    const saved = await saveProduct(plan.product, plan.localeValues);
    for (const [locale, expected] of Object.entries(plan.localeValues)) {
      const actual = currentCopy(saved, locale);
      for (const [field, value] of Object.entries(expected)) {
        if (actual[field] !== value) throw new Error(`Verification failed for ${plan.product.slug} ${locale}.${field}.`);
      }
    }
    console.log(`Verified ${plan.product.slug} (${plan.changes.length} fields).`);
  }
  console.log("Import and field-by-field verification completed.");
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : "Product-copy import failed.");
    process.exitCode = 1;
  })
  .finally(() => rm(tempDir, { recursive: true, force: true }));
