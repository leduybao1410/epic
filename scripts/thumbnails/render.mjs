#!/usr/bin/env node
/**
 * Event thumbnail renderer.
 *
 * Renders `poster.html` with a per-event config into a 1:1 master (site card,
 * hero and OG image) plus a 1080x1920 story variant. The poster is real HTML,
 * so every event reuses the same brand typography (Fraunces / Inter /
 * JetBrains Mono) and the bag row is generated from `origins.json`, which is
 * kept in sync with the WooCommerce products instead of a screenshot.
 *
 * Usage:
 *   node scripts/thumbnails/render.mjs                        # both formats
 *   node scripts/thumbnails/render.mjs square                 # one format
 *   node scripts/thumbnails/render.mjs story --config configs/cupping-2026-11.json
 *
 * Output:
 *   outputs/thumbnails/<basename>/<format>.png   review copy, full resolution
 *   Marketing/Media/images/events/<basename>-<format>.jpg   upload copy
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../..");
const CHROME =
  process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const marketingDir = path.resolve(repoRoot, "../../Marketing/Media/images/events");

/** Longest edge of the JPEG we hand to WordPress; the poster is designed at this size. */
const FORMATS = {
  square: { width: 1200, height: 1200, label: "1200" },
  story: { width: 1080, height: 1920, label: "1080x1920" },
};

function parseArgs(argv) {
  const args = { formats: [], config: "configs/cupping-2026-11.json" };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--config") {
      args.config = argv[i + 1];
      i += 1;
    } else if (FORMATS[arg]) {
      args.formats.push(arg);
    } else {
      throw new Error(`Unknown argument "${arg}". Use a format name (${Object.keys(FORMATS).join(", ")}) or --config <path>.`);
    }
  }
  if (args.formats.length === 0) args.formats = Object.keys(FORMATS);
  return args;
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function twoDigitScale(number) {
  return String(number).padStart(2, "0");
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const configPath = path.resolve(here, args.config);
  const config = readJson(configPath);
  const origins = readJson(path.join(here, "origins.json"));

  if (!fs.existsSync(CHROME)) {
    throw new Error(`Chrome not found at ${CHROME}. Set CHROME_BIN to a Chromium binary.`);
  }

  const photoPath = path.resolve(repoRoot, config.photo);
  if (!fs.existsSync(photoPath)) throw new Error(`Photo not found: ${photoPath}`);
  const photoUrl = pathToFileURL(photoPath).href;

  const picked = (config.origins || []).map((key) => {
    const origin = origins[key];
    if (!origin) throw new Error(`Origin "${key}" is missing from origins.json`);
    return origin;
  });
  if (picked.length === 0) throw new Error("config.origins is empty");

  const template = fs.readFileSync(path.join(here, "poster.html"), "utf8");
  const tmpDir = path.join(here, ".tmp");
  const previewDir = path.join(repoRoot, "outputs/thumbnails", config.basename);
  fs.mkdirSync(tmpDir, { recursive: true });
  fs.mkdirSync(previewDir, { recursive: true });
  fs.mkdirSync(marketingDir, { recursive: true });

  const results = [];

  for (const format of args.formats) {
    const spec = FORMATS[format];
    const data = {
      format,
      photoUrl,
      photoPosition: config.photoPosition,
      badge: config.badge,
      eyebrow: config.eyebrow,
      headline: config.headline,
      subline: config.subline,
      date: config.date,
      venue: config.venue,
      recurrence: config.recurrence,
      cta: config.cta,
      origins: picked,
    };

    const htmlPath = path.join(tmpDir, `${format}.html`);
    const html = template.replace(
      "__POSTER_DATA__",
      JSON.stringify(data).replace(/</g, "\\u003c"),
    );
    fs.writeFileSync(htmlPath, html, "utf8");

    const pngPath = path.join(previewDir, `${format}.png`);
    const profileDir = path.join(tmpDir, `chrome-${format}`);
    fs.rmSync(profileDir, { recursive: true, force: true });

    execFileSync(
      CHROME,
      [
        "--headless=new",
        "--disable-gpu",
        "--hide-scrollbars",
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-lcd-text",
        `--user-data-dir=${profileDir}`,
        `--force-device-scale-factor=${twoDigitScale(2)}`,
        `--window-size=${spec.width},${spec.height}`,
        "--virtual-time-budget=6000",
        `--screenshot=${pngPath}`,
        pathToFileURL(htmlPath).href,
      ],
      { stdio: ["ignore", "ignore", "pipe"] },
    );

    if (!fs.existsSync(pngPath)) throw new Error(`Chrome did not write ${pngPath}`);

    const jpgPath = path.join(marketingDir, `${config.basename}-${spec.label}.jpg`);
    execFileSync("sips", ["-z", String(spec.height), String(spec.width), pngPath, "--out", pngPath], {
      stdio: "ignore",
    });
    execFileSync(
      "sips",
      ["-s", "format", "jpeg", "-s", "formatOptions", "88", pngPath, "--out", jpgPath],
      { stdio: "ignore" },
    );

    const sizeKb = Math.round(fs.statSync(jpgPath).size / 1024);
    results.push({ format, preview: pngPath, upload: jpgPath, sizeKb });
  }

  for (const result of results) {
    console.log(`${result.format.padEnd(7)} ${String(result.sizeKb).padStart(4)} KB  ${result.upload}`);
    console.log(`${"".padEnd(7)} preview           ${result.preview}`);
  }
}

main();
