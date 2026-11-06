#!/usr/bin/env node
/**
 * Product-range poster renderer (4 products, 2x2 grid) in 1:1 and 16:9.
 *
 * Usage:
 *   node scripts/social-posts/render-range.mjs                    # both formats
 *   node scripts/social-posts/render-range.mjs landscape          # one format
 *   node scripts/social-posts/render-range.mjs --config configs/range-affiliate-cotuong.json
 *
 * The QR encodes `baseUrl` + the config's utm params (+ utm_content = format),
 * so each format reports separately in analytics. Output:
 *   outputs/social-posts/<basename>/<format>.png
 *   outputs/social-posts/<basename>/caption.md
 *   Marketing/Media/images/social/<basename>-<w>x<h>.jpg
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
  landscape: { width: 1920, height: 1080, label: "1920x1080" },
};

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
  const args = { formats: [], config: "configs/range-affiliate-cotuong.json" };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--config") {
      args.config = argv[(i += 1)];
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

function buildFontsCss() {
  const blocks = [];
  for (const [family, weight, prefix] of FONT_FACES) {
    for (const [subset, range] of Object.entries(SUBSETS)) {
      const file = path.join(fontsDir, `${prefix}-${subset}.woff2`);
      if (!fs.existsSync(file)) continue;
      blocks.push(
        `@font-face { font-family: "${family}"; font-style: normal; font-weight: ${weight}; font-display: block; src: url("${pathToFileURL(file).href}") format("woff2"); unicode-range: ${range}; }`,
      );
    }
  }
  if (blocks.length === 0) throw new Error(`No fonts found in ${fontsDir}`);
  return blocks.join("\n");
}

function trackedUrl(config, format) {
  const url = new URL(config.baseUrl);
  for (const [key, value] of Object.entries({ ...config.utm, utm_content: `range_${format}` })) {
    url.searchParams.set(key, value);
  }
  return url.toString();
}

function buildCaption(config, url) {
  const c = config.caption;
  return [c.hook, "", ...c.lines.flatMap((l) => [l, ""]), c.cta.replace("__URL__", url), c.contact, "", c.hashtags, ""].join("\n");
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const config = JSON.parse(fs.readFileSync(path.resolve(here, args.config), "utf8"));
  if (!fs.existsSync(CHROME)) throw new Error(`Chrome not found at ${CHROME}. Set CHROME_BIN.`);

  const products = config.products.map((p) => {
    const file = path.resolve(repoRoot, p.image);
    if (!fs.existsSync(file)) throw new Error(`Image not found: ${file}`);
    return { ...p, imageUrl: pathToFileURL(file).href };
  });

  const template = fs.readFileSync(path.join(here, "range.html"), "utf8").replace("__FONTS_CSS__", buildFontsCss());
  const tmpDir = path.join(here, ".tmp");
  const outDir = path.join(repoRoot, "outputs/social-posts", config.basename);
  fs.mkdirSync(tmpDir, { recursive: true });
  fs.mkdirSync(outDir, { recursive: true });
  fs.mkdirSync(marketingDir, { recursive: true });

  for (const format of args.formats) {
    const spec = FORMATS[format];
    const url = trackedUrl(config, format);
    const qrDataUrl = await QRCode.toDataURL(url, {
      errorCorrectionLevel: "M",
      margin: 2,
      width: 640,
      color: { dark: "#1a1512", light: "#fffdf9" },
    });
    const data = { ...config, products, format, qrDataUrl };
    delete data.caption;

    const htmlPath = path.join(tmpDir, `range-${format}.html`);
    fs.writeFileSync(
      htmlPath,
      template.replace("__POSTER_DATA__", JSON.stringify(data).replace(/</g, "\\u003c")),
      "utf8",
    );

    const pngPath = path.join(outDir, `${format}.png`);
    const profileDir = path.join(tmpDir, `chrome-range-${format}`);
    fs.rmSync(profileDir, { recursive: true, force: true });
    execFileSync(
      CHROME,
      [
        "--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run",
        "--no-default-browser-check", "--disable-lcd-text", "--allow-file-access-from-files",
        `--user-data-dir=${profileDir}`, "--force-device-scale-factor=2",
        `--window-size=${spec.width},${spec.height}`, "--virtual-time-budget=6000",
        `--screenshot=${pngPath}`, pathToFileURL(htmlPath).href,
      ],
      { stdio: ["ignore", "ignore", "pipe"] },
    );
    if (!fs.existsSync(pngPath)) throw new Error(`Chrome did not write ${pngPath}`);

    const jpgPath = path.join(marketingDir, `${config.basename}-${spec.label}.jpg`);
    execFileSync("sips", ["-z", String(spec.height), String(spec.width), pngPath, "--out", pngPath], { stdio: "ignore" });
    execFileSync("sips", ["-s", "format", "jpeg", "-s", "formatOptions", "90", pngPath, "--out", jpgPath], { stdio: "ignore" });

    console.log(`${format.padEnd(10)} ${Math.round(fs.statSync(jpgPath).size / 1024)} KB  ${jpgPath}`);
    console.log(`${"".padEnd(10)} QR -> ${url}`);
  }

  fs.writeFileSync(path.join(outDir, "caption.md"), buildCaption(config, trackedUrl(config, "square")), "utf8");
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
