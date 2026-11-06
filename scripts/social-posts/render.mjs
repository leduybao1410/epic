#!/usr/bin/env node
/**
 * Social post renderer.
 *
 * Renders `promo.html` with a per-promotion config into the three social
 * formats we publish: 1:1 feed, 4:5 feed and 9:16 story. Same brand system as
 * the event poster (Fraunces / Inter / JetBrains Mono, dark ink stage, orange
 * accents), but tuned for a product promotion — headline, bag mock, price,
 * stock and CTA.
 *
 * Usage:
 *   node scripts/social-posts/render.mjs                       # every format
 *   node scripts/social-posts/render.mjs story                 # one format
 *   node scripts/social-posts/render.mjs --config configs/kenya-flash-sale-2026-11.json
 *
 * Output:
 *   outputs/social-posts/<basename>/<format>.png   review copy
 *   outputs/social-posts/<basename>/caption.md     ready-to-paste copy
 *   outputs/social-posts/<basename>/preview.html   contact sheet
 *   Marketing/Media/images/social/<basename>-<w>x<h>.jpg   upload copy
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import QRCode from "qrcode";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../..");
const CHROME =
  process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const fontsDir = path.resolve(repoRoot, "scripts/name-cards/fonts");
const marketingDir = path.resolve(repoRoot, "../../Marketing/Media/images/social");

const FORMATS = {
  square: { width: 1200, height: 1200, label: "1200x1200" },
  portrait: { width: 1080, height: 1350, label: "1080x1350" },
  story: { width: 1080, height: 1920, label: "1080x1920" },
};

/** Subset ranges match the vendored Google Fonts files. */
const SUBSETS = {
  latin:
    "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD",
  "latin-ext":
    "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF",
  vietnamese:
    "U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB",
};

const FONT_FACES = [
  ["Fraunces", 400, "fraunces-400"],
  ["Fraunces", 600, "fraunces-600"],
  ["Inter", 400, "inter-400"],
  ["Inter", 500, "inter-500"],
  ["JetBrains Mono", 400, "jetbrains-mono-400"],
];

function parseArgs(argv) {
  const args = { formats: [], config: "configs/kenya-flash-sale-2026-11.json" };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--config") {
      args.config = argv[i + 1];
      i += 1;
    } else if (FORMATS[arg]) {
      args.formats.push(arg);
    } else {
      throw new Error(
        `Unknown argument "${arg}". Use a format (${Object.keys(FORMATS).join(", ")}) or --config <path>.`,
      );
    }
  }
  if (args.formats.length === 0) args.formats = Object.keys(FORMATS);
  return args;
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

/** @font-face block pointing at the vendored woff2 files, so rendering is offline. */
function buildFontsCss() {
  if (!fs.existsSync(fontsDir)) {
    throw new Error(
      `Fonts not found at ${fontsDir}. They live in scripts/name-cards/fonts and are committed.`,
    );
  }

  const blocks = [];
  for (const [family, weight, prefix] of FONT_FACES) {
    for (const [subset, range] of Object.entries(SUBSETS)) {
      const file = path.join(fontsDir, `${prefix}-${subset}.woff2`);
      if (!fs.existsSync(file)) continue;
      blocks.push(
        [
          "@font-face {",
          `  font-family: "${family}";`,
          `  font-style: normal;`,
          `  font-weight: ${weight};`,
          `  font-display: block;`,
          `  src: url("${pathToFileURL(file).href}") format("woff2");`,
          `  unicode-range: ${range};`,
          "}",
        ].join("\n"),
      );
    }
  }
  return blocks.join("\n");
}

function buildCaption(config) {
  const c = config.caption;
  return [
    c.hook,
    "",
    ...c.lines.flatMap((line) => [line, ""]),
    c.cta,
    c.contact,
    "",
    c.hashtags,
    "",
  ].join("\n");
}

function buildPreview(config, results) {
  const cards = results
    .map(
      (result) => `
      <figure>
        <img src="${path.basename(result.preview)}" alt="${result.format}">
        <figcaption>${result.format} · ${result.width}×${result.height}</figcaption>
      </figure>`,
    )
    .join("");

  return `<!doctype html>
<html lang="vi"><head><meta charset="utf-8"><title>${config.basename}</title>
<style>
  body { margin: 0; padding: 48px; background: #17120f; color: #faf7f2;
         font: 14px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; }
  h1 { font-size: 18px; letter-spacing: .18em; text-transform: uppercase; margin: 0 0 32px; }
  main { display: flex; flex-wrap: wrap; gap: 40px; align-items: flex-start; }
  figure { margin: 0; }
  img { display: block; width: auto; max-height: 620px; box-shadow: 0 20px 50px rgba(0,0,0,.6); }
  figcaption { margin-top: 12px; color: #9c9184; letter-spacing: .12em; text-transform: uppercase; font-size: 11px; }
</style></head>
<body><h1>${config.basename}</h1><main>${cards}</main></body></html>`;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const configPath = path.resolve(here, args.config);
  const config = readJson(configPath);

  if (!config.url) throw new Error("config.url is required — it is what the QR encodes");
  const qrDataUrl = await QRCode.toDataURL(config.url, {
    errorCorrectionLevel: "M",
    margin: 3,
    width: 640,
    color: { dark: "#1a1512", light: "#fffdf9" },
  });

  if (!fs.existsSync(CHROME)) {
    throw new Error(`Chrome not found at ${CHROME}. Set CHROME_BIN to a Chromium binary.`);
  }

  const photoPath = path.resolve(repoRoot, config.photo);
  if (!fs.existsSync(photoPath)) throw new Error(`Photo not found: ${photoPath}`);
  const photoUrl = pathToFileURL(photoPath).href;

  let heroPhotoUrl = null;
  if (config.heroPhoto) {
    const heroPath = path.resolve(repoRoot, config.heroPhoto);
    if (!fs.existsSync(heroPath)) throw new Error(`Hero photo not found: ${heroPath}`);
    heroPhotoUrl = pathToFileURL(heroPath).href;
  }

  const template = fs.readFileSync(path.join(here, "promo.html"), "utf8").replace(
    "__FONTS_CSS__",
    buildFontsCss(),
  );

  const tmpDir = path.join(here, ".tmp");
  const previewDir = path.join(repoRoot, "outputs/social-posts", config.basename);
  fs.mkdirSync(tmpDir, { recursive: true });
  fs.mkdirSync(previewDir, { recursive: true });
  fs.mkdirSync(marketingDir, { recursive: true });

  const results = [];

  for (const format of args.formats) {
    const spec = FORMATS[format];
    const data = {
      format,
      layout: config.layout || "trio",
      photoUrl,
      heroPhotoUrl,
      photoPosition: config.photoPosition,
      badge: config.badge,
      eyebrow: config.eyebrow,
      headline: config.headline,
      subline: config.subline,
      product: config.product,
      price: config.price,
      stock: config.stock,
      cta: config.cta,
      url: config.url,
      qrDataUrl,
      qrLabel: config.qrLabel,
      footline: config.footline,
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
        "--allow-file-access-from-files",
        `--user-data-dir=${profileDir}`,
        "--force-device-scale-factor=2",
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
      ["-s", "format", "jpeg", "-s", "formatOptions", "90", pngPath, "--out", jpgPath],
      { stdio: "ignore" },
    );

    const sizeKb = Math.round(fs.statSync(jpgPath).size / 1024);
    results.push({
      format,
      width: spec.width,
      height: spec.height,
      preview: pngPath,
      upload: jpgPath,
      sizeKb,
    });
  }

  fs.writeFileSync(path.join(previewDir, "caption.md"), buildCaption(config), "utf8");
  fs.writeFileSync(path.join(previewDir, "preview.html"), buildPreview(config, results), "utf8");

  for (const result of results) {
    console.log(`${result.format.padEnd(9)} ${String(result.sizeKb).padStart(4)} KB  ${result.upload}`);
    console.log(`${"".padEnd(9)} preview           ${result.preview}`);
  }
  console.log(`${"".padEnd(9)} caption           ${path.join(previewDir, "caption.md")}`);
  console.log(`${"".padEnd(9)} contact sheet     ${path.join(previewDir, "preview.html")}`);
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
