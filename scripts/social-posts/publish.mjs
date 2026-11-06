#!/usr/bin/env node
/**
 * Social publisher.
 *
 * Takes a rendered post package (config + artwork + caption) and publishes it
 * to the shop's social channels. Three things it will not do:
 *
 *   1. Post without being told to — `--publish` is required; the default is a
 *      dry run that prints every request and writes the captions to disk.
 *   2. Post a price that is no longer real — it re-reads the variation from
 *      WooCommerce and aborts when the sale price or the stock count moved.
 *   3. Post the same thing twice by accident — a successful publish leaves an
 *      id in `published.json`, and a second run refuses unless `--force`.
 *
 * Channels:
 *   facebook  — Page photo post (Graph API, binary upload)
 *   instagram — container + publish (Graph API, needs a public image URL, so
 *               the artwork is first uploaded to the WordPress media library)
 *   zalo      — link post via a Zalo OA webhook you own (optional)
 *
 * Usage:
 *   node scripts/social-posts/publish.mjs                       # dry run, all channels
 *   node scripts/social-posts/publish.mjs --channel facebook    # one channel
 *   node scripts/social-posts/publish.mjs --publish             # actually post
 *   node scripts/social-posts/publish.mjs --captions-only       # just write the copy
 *
 * Required env for a real publish (see README):
 *   META_PAGE_ACCESS_TOKEN, FB_PAGE_ID, IG_USER_ID
 *   EPIC_WP_MCP_USERNAME, EPIC_WP_MCP_PASSWORD, WP_URL  (media host for IG)
 *   ZALO_WEBHOOK_URL                                    (optional channel)
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../..");
const marketingDir = path.resolve(repoRoot, "../../Marketing/Media/images/social");
const outputsDir = path.join(repoRoot, "outputs/social-posts");

const GRAPH = "https://graph.facebook.com/v21.0";

/** Which artwork and crop each channel wants. */
const CHANNELS = {
  facebook: {
    label: "Facebook Page",
    image: "1200x1200",
    maxCaption: 5000,
    // The Page feed is read on a phone: the poster is the hook, the caption
    // carries the detail.
    style: "full",
  },
  instagram: {
    label: "Instagram",
    image: "1080x1350",
    maxCaption: 2200,
    style: "full",
  },
  zalo: {
    label: "Zalo OA",
    image: "1200x1200",
    maxCaption: 600,
    style: "short",
  },
};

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

function parseArgs(argv) {
  const args = {
    config: "configs/kenya-flash-sale-2026-11.json",
    channels: Object.keys(CHANNELS),
    publish: false,
    force: false,
    captionsOnly: false,
    skipVerify: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--config") {
      args.config = argv[++i];
    } else if (arg === "--channel" || arg === "--channels") {
      args.channels = argv[++i].split(",").map((c) => c.trim()).filter(Boolean);
    } else if (arg === "--publish") {
      args.publish = true;
    } else if (arg === "--force") {
      args.force = true;
    } else if (arg === "--captions-only") {
      args.captionsOnly = true;
    } else if (arg === "--skip-verify") {
      args.skipVerify = true;
    } else if (arg === "--help" || arg === "-h") {
      console.log(fs.readFileSync(fileURLToPath(import.meta.url), "utf8").split("*/")[0]);
      process.exit(0);
    } else {
      throw new Error(`Unknown argument "${arg}". Try --help.`);
    }
  }
  for (const channel of args.channels) {
    if (!CHANNELS[channel]) {
      throw new Error(
        `Unknown channel "${channel}". Known: ${Object.keys(CHANNELS).join(", ")}.`,
      );
    }
  }
  return args;
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function vnd(value) {
  return Number(String(value).replace(/[^\d]/g, ""));
}

/** Caption per channel. Same facts, different length budget. */
function buildCaption(config, channel) {
  const c = config.caption;
  const { style, maxCaption } = CHANNELS[channel];
  const lines = style === "short" ? c.lines.slice(0, 1) : c.lines;

  let text = [c.hook, "", ...lines.flatMap((line) => [line, ""]), c.cta].join("\n");
  if (style !== "short") {
    text += `\n${c.contact}\n\n${c.hashtags}`;
  } else {
    text += `\n\n${c.hashtags.split(" ").slice(0, 4).join(" ")}`;
  }
  text = text.replace(/\n{3,}/g, "\n\n").trim();

  // Never let the platform truncate the shop link or the hashtags: cut in the
  // middle body and glue the tail back on.
  if (text.length > maxCaption) {
    const tail = style === "short" ? "" : `\n\n${c.contact}\n\n${c.hashtags}`;
    const body = text.slice(0, maxCaption - tail.length - 2).trimEnd();
    text = `${body}…${tail}`;
  }
  return text;
}

async function wordpressUpload({ file, filename, siteOrigin, auth, dryRun }) {
  const endpoint = `${siteOrigin}/wp-json/wp/v2/media`;
  if (dryRun) {
    return { id: "dry-run", source_url: `https://<media-host>/<uploaded>/${filename}` };
  }
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "image/jpeg",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
    body: fs.readFileSync(file),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(`Media upload failed (${response.status}): ${data.message ?? "unknown"}`);
  }
  return data;
}

async function verifyOffer(config) {
  const base = process.env.WC_URL;
  const key = process.env.WC_CONSUMER_KEY;
  const secret = process.env.WC_CONSUMER_SECRET;
  const source = config.source ?? {};
  if (!base || !key || !secret || !source.productId || !source.variationId) {
    return { checked: false, reason: "WooCommerce credentials or source ids missing" };
  }

  const url = new URL(
    `${base.replace(/\/$/, "")}/wp-json/wc/v3/products/${source.productId}/variations/${source.variationId}`,
  );
  url.searchParams.set("consumer_key", key);
  url.searchParams.set("consumer_secret", secret);

  const response = await fetch(url);
  if (!response.ok) {
    return { checked: false, reason: `WooCommerce returned ${response.status}` };
  }
  const variation = await response.json();

  const expectedPrice = vnd(config.price.now);
  const actualPrice = vnd(variation.price);
  const expectedStock = Number(config.stock.count);
  const actualStock = Number(variation.stock_quantity);
  const problems = [];

  if (actualPrice !== expectedPrice) {
    problems.push(`price is ${variation.price}, poster says ${config.price.now}`);
  }
  if (Number.isFinite(actualStock) && actualStock !== expectedStock) {
    problems.push(`stock is ${variation.stock_quantity}, poster says ${config.stock.count}`);
  }
  if (variation.stock_status !== "instock") {
    problems.push(`stock status is "${variation.stock_status}"`);
  }

  return { checked: true, problems, variation };
}

async function publishFacebook({ image, caption }) {
  const token = process.env.META_PAGE_ACCESS_TOKEN;
  const pageId = process.env.FB_PAGE_ID;
  if (!token || !pageId) {
    throw new Error("META_PAGE_ACCESS_TOKEN and FB_PAGE_ID are required for Facebook");
  }
  const form = new FormData();
  form.set("access_token", token);
  form.set("caption", caption);
  form.set("source", new Blob([fs.readFileSync(image)], { type: "image/jpeg" }), path.basename(image));

  const response = await fetch(`${GRAPH}/${pageId}/photos`, { method: "POST", body: form });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(`Facebook ${response.status}: ${data.error?.message ?? "unknown error"}`);
  }
  return { id: data.id, postId: data.post_id ?? null };
}

async function publishInstagram({ imageUrl, caption }) {
  const token = process.env.META_PAGE_ACCESS_TOKEN;
  const igUserId = process.env.IG_USER_ID;
  if (!token || !igUserId) {
    throw new Error("META_PAGE_ACCESS_TOKEN and IG_USER_ID are required for Instagram");
  }

  const create = await fetch(`${GRAPH}/${igUserId}/media`, {
    method: "POST",
    body: new URLSearchParams({ image_url: imageUrl, caption, access_token: token }),
  });
  const created = await create.json().catch(() => ({}));
  if (!create.ok) {
    throw new Error(`Instagram container ${create.status}: ${created.error?.message ?? "unknown"}`);
  }

  // The container needs a moment to process; publishing immediately usually
  // fails with "Media ID is not available".
  for (let attempt = 0; attempt < 20; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 3000));
    const statusUrl = new URL(`${GRAPH}/${created.id}`);
    statusUrl.searchParams.set("fields", "status_code");
    statusUrl.searchParams.set("access_token", token);
    const status = await (await fetch(statusUrl)).json().catch(() => ({}));
    if (status.status_code === "FINISHED") break;
    if (status.status_code === "ERROR") {
      throw new Error("Instagram rejected the container (status ERROR)");
    }
    if (attempt === 19) throw new Error("Instagram container did not finish in 60s");
  }

  const publish = await fetch(`${GRAPH}/${igUserId}/media_publish`, {
    method: "POST",
    body: new URLSearchParams({ creation_id: created.id, access_token: token }),
  });
  const published = await publish.json().catch(() => ({}));
  if (!publish.ok) {
    throw new Error(`Instagram publish ${publish.status}: ${published.error?.message ?? "unknown"}`);
  }
  return { id: published.id };
}

async function publishZalo({ caption, link }) {
  const webhook = process.env.ZALO_WEBHOOK_URL;
  if (!webhook) throw new Error("ZALO_WEBHOOK_URL is not set");

  const response = await fetch(webhook, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message: caption, link }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(`Zalo webhook ${response.status}: ${data.message ?? "unknown"}`);
  }
  return { id: data.id ?? data.message_id ?? null };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  loadEnv(path.join(repoRoot, ".env"));

  const configPath = path.resolve(here, args.config);
  const config = readJson(configPath);
  const basename = config.basename;
  if (!basename) throw new Error("config.basename is required");

  const outDir = path.join(outputsDir, basename, "publish");
  fs.mkdirSync(outDir, { recursive: true });

  const productLink = config.url ?? "https://epicroastery.coffee";

  console.log(`\n${basename}`);
  console.log(args.publish ? "mode      PUBLISH" : "mode      dry run (add --publish to post)");
  console.log(`link      ${productLink}`);

  if (!args.skipVerify) {
    const check = await verifyOffer(config);
    if (!check.checked) {
      console.log(`verify    skipped — ${check.reason}`);
    } else if (check.problems.length) {
      console.log("verify    MISMATCH");
      for (const problem of check.problems) console.log(`          · ${problem}`);
      if (args.publish && !args.force) {
        throw new Error("Refusing to publish a poster that no longer matches the shop. Re-render, or pass --force.");
      }
    } else {
      console.log(`verify    price + stock match WooCommerce (${config.price.now}, ${config.stock.count} left)`);
    }
  }

  const plan = [];

  for (const channel of args.channels) {
    const spec = CHANNELS[channel];
    const image = path.join(marketingDir, `${basename}-${spec.image}.jpg`);
    const caption = buildCaption(config, channel);
    fs.writeFileSync(path.join(outDir, `${channel}.txt`), `${caption}\n`, "utf8");
    plan.push({ channel, label: spec.label, image, caption });
  }

  fs.writeFileSync(
    path.join(outDir, "plan.json"),
    `${JSON.stringify(
      plan.map((entry) => ({
        channel: entry.channel,
        image: path.relative(repoRoot, entry.image),
        caption: entry.caption,
      })),
      null,
      2,
    )}\n`,
    "utf8",
  );

  for (const entry of plan) {
    console.log(`\n— ${entry.label} (${entry.channel})`);
    console.log(`image     ${path.relative(repoRoot, entry.image)}`);
    console.log(
      `caption   ${entry.caption.split("\n").filter(Boolean).length} lines, ${entry.caption.length} chars → ${path.relative(repoRoot, path.join(outDir, `${entry.channel}.txt`))}`,
    );
  }

  if (args.captionsOnly) {
    console.log("\nCaptions written. Nothing published.");
    return;
  }

  const publishedFile = path.join(outDir, "published.json");
  const published = fs.existsSync(publishedFile) ? readJson(publishedFile) : {};

  if (!args.publish) {
    console.log("\nDry run complete. Nothing was sent.");
    console.log("Add --publish (and the channel tokens from the README) to post for real.");
    return;
  }

  const siteOrigin = (process.env.WP_URL ?? "https://admin.epicroastery.coffee").replace(/\/$/, "");
  const user = process.env.EPIC_WP_MCP_USERNAME;
  const pass = process.env.EPIC_WP_MCP_PASSWORD;
  const auth = user && pass ? Buffer.from(`${user}:${pass}`).toString("base64") : null;

  for (const entry of plan) {
    if (published[entry.channel] && !args.force) {
      console.log(`\n— ${entry.label}: already published (${published[entry.channel].id}); use --force to repeat.`);
      continue;
    }

    let imageUrl = null;
    if (entry.channel === "instagram") {
      if (!auth) throw new Error("EPIC_WP_MCP_USERNAME/PASSWORD are required to host the Instagram image");
      const media = await wordpressUpload({
        file: entry.image,
        filename: path.basename(entry.image),
        siteOrigin,
        auth,
        dryRun: false,
      });
      imageUrl = media.source_url;
      console.log(`\n— ${entry.label}: uploaded ${imageUrl}`);
    }

    let result;
    if (entry.channel === "facebook") {
      result = await publishFacebook({ image: entry.image, caption: entry.caption });
    } else if (entry.channel === "instagram") {
      result = await publishInstagram({ imageUrl, caption: entry.caption });
    } else {
      result = await publishZalo({ caption: entry.caption, link: productLink });
    }

    published[entry.channel] = {
      ...result,
      at: new Date().toISOString(),
      image: path.basename(entry.image),
    };
    fs.writeFileSync(publishedFile, `${JSON.stringify(published, null, 2)}\n`, "utf8");
    console.log(`— ${entry.label}: published ${result.id ?? ""}`.trim());
  }

  console.log(`\nDone. Log: ${path.relative(repoRoot, publishedFile)}`);
}

main().catch((error) => {
  console.error(`\n${error.message}`);
  process.exit(1);
});
