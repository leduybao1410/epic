#!/usr/bin/env node
/**
 * EPIC name cards — print renderer.
 *
 * Physical card only: 90 x 55 mm trim, 96 x 61 mm with 3 mm bleed. There is no
 * web version of these cards on purpose — contact details are personal data and
 * do not belong in a crawlable site tree.
 *
 * For every card in cards.json this writes, under outputs/name-cards/<slug>/:
 *
 *   front.png   96 x 61 mm @ 300 dpi (1134 x 720 px), bleed included
 *   back.png    same
 *   proof.pdf   A4 landscape, both faces with crop marks — what you send
 *               the printer / take to the shop for a proof
 *   preview.png both faces side by side on a neutral ground, for approval
 *
 * Usage:
 *   node scripts/name-cards/render.mjs                 # every card
 *   node scripts/name-cards/render.mjs --card lan      # one card
 *   node scripts/name-cards/render.mjs --list          # show configured cards
 *
 * Requires Google Chrome (CHROME_BIN overrides the default path).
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

/** 96 mm x 61 mm at 300 dpi. Kept as integers so Chrome writes an exact canvas. */
const ART = { width: 1134, height: 720 };
const QR_MM = 22;
const QR_MARGIN = 2; // modules of quiet zone; the paper supplies the rest

const LABELS = {
  vi: { scan: "QUÉT ĐỂ TRUY CẬP" },
  en: { scan: "SCAN TO VISIT" },
};

function parseArgs(argv) {
  const args = { card: null, theme: null, guides: false, list: false, keepTmp: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--card") {
      args.card = argv[i + 1];
      i += 1;
    } else if (arg === "--theme") {
      args.theme = argv[i + 1];
      i += 1;
    } else if (arg === "--guides") args.guides = true;
    else if (arg === "--list") args.list = true;
    else if (arg === "--keep-tmp") args.keepTmp = true;
    else throw new Error(`Unknown argument "${arg}".`);
  }
  if (args.theme && !["light", "dark"].includes(args.theme)) {
    throw new Error('--theme must be "light" or "dark".');
  }
  return args;
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

/**
 * Builds the QR as a single SVG path. Doing it here instead of importing an
 * <img> keeps the modules crisp at any size and makes the quiet zone explicit.
 * The encoded URL is the website with print attribution, never a file download:
 * a scan has to work on a stranger's phone with nothing installed.
 */
function buildQr(text) {
  const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
  const count = qr.modules.size;
  const cells = qr.modules.data;
  const total = count + QR_MARGIN * 2;

  let d = "";
  for (let y = 0; y < count; y += 1) {
    let x = 0;
    while (x < count) {
      if (!cells[y * count + x]) {
        x += 1;
        continue;
      }
      let run = 1;
      while (x + run < count && cells[y * count + x + run]) run += 1;
      d += `M${x + QR_MARGIN} ${y + QR_MARGIN}h${run}v1h-${run}z`;
      x += run;
    }
  }

  if (!d) throw new Error("QR encoder produced an empty matrix.");

  return {
    version: qr.version,
    modules: count,
    moduleMm: QR_MM / total,
    svg:
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" ` +
      `shape-rendering="crispEdges" role="img" aria-label="EPIC website QR code">` +
      `<path d="${d}" fill="#000000"/></svg>`,
  };
}

function validateCard(brand, slug, card) {
  const errors = [];
  const warnings = [];
  if (!/^[a-z0-9][a-z0-9-]{0,11}$/.test(slug)) {
    errors.push(`slug "${slug}" must be lowercase letters/digits/hyphens, max 12 chars`);
  }
  if (!card.name || !card.name.trim()) errors.push("missing name");
  if (!card.title || !card.title.trim()) errors.push("missing title");
  if (!card.phone || !/^\+?[\d\s().-]{8,}$/.test(card.phone)) errors.push("missing or malformed phone");
  if (card.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(card.email)) errors.push("malformed email");
  if (card.lang && !LABELS[card.lang]) errors.push(`lang must be one of ${Object.keys(LABELS).join(", ")}`);
  if (card.theme && !["light", "dark"].includes(card.theme)) errors.push('theme must be "light" or "dark"');
  if (card.phone && card.phone.replace(/\D/g, "").length < 9) errors.push("phone looks too short");
  if (!brand.hotline) errors.push("brand.hotline missing");

  // Layout risks, not invalid data: common in Vietnamese names, so they warn
  // and still render — the human must look at front.png before printing.
  if (card.name && card.name.length > 26) warnings.push("name is long — check front.png for wrapping");
  if (card.title && card.title.length > 38) warnings.push("title is long — check front.png for wrapping");
  if (card.email && card.email.length > 30) warnings.push("email is long — check the contact row");

  return { errors, warnings };
}

function chromeScreenshot(htmlPath, pngPath, width, height, profileDir, extra = []) {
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
      "--force-color-profile=srgb",
      ...extra,
      `--user-data-dir=${profileDir}`,
      "--force-device-scale-factor=1",
      `--window-size=${width},${height}`,
      "--virtual-time-budget=5000",
      `--screenshot=${pngPath}`,
      pathToFileURL(htmlPath).href,
    ],
    { stdio: ["ignore", "ignore", "pipe"] },
  );
  if (!fs.existsSync(pngPath)) throw new Error(`Chrome wrote no screenshot to ${pngPath}`);
}

function chromePdf(htmlPath, pdfPath, profileDir) {
  fs.rmSync(profileDir, { recursive: true, force: true });
  execFileSync(
    CHROME,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-lcd-text",
      "--force-color-profile=srgb",
      "--no-pdf-header-footer",
      `--user-data-dir=${profileDir}`,
      "--virtual-time-budget=5000",
      `--print-to-pdf=${pdfPath}`,
      pathToFileURL(htmlPath).href,
    ],
    { stdio: ["ignore", "ignore", "pipe"] },
  );
  if (!fs.existsSync(pdfPath)) throw new Error(`Chrome wrote no PDF to ${pdfPath}`);
}

function pngSize(file) {
  const out = execFileSync("sips", ["-g", "pixelWidth", "-g", "pixelHeight", file], {
    encoding: "utf8",
  });
  const width = Number(out.match(/pixelWidth:\s*(\d+)/)?.[1]);
  const height = Number(out.match(/pixelHeight:\s*(\d+)/)?.[1]);
  return { width, height };
}

/**
 * Decodes the QR straight out of the rendered PNG, so a card that would not
 * scan never reaches a printer. Optional: needs opencv-python.
 */
function verifyQr(pngPath) {
  try {
    const payload = execFileSync("python3", [path.join(here, "verify-qr.py"), pngPath], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    return { status: "ok", payload };
  } catch (error) {
    return { status: error.status === 2 ? "skipped" : "failed" };
  }
}

/** The A4 sheet the shop proofs from: both faces at real size, with crop marks. */
function proofSheet({ brand, card, slug, theme, qrUrl, frontPng, backPng }) {
  const src = (file) => pathToFileURL(file).href;
  const marks = (side) => `
    <div class="marks ${side}">
      <span class="m m-tl"></span><span class="m m-tr"></span>
      <span class="m m-bl"></span><span class="m m-br"></span>
    </div>`;

  return `<!doctype html>
<html lang="vi"><head><meta charset="utf-8"><title>EPIC card proof — ${slug}</title>
<style>
  @page { size: A4 landscape; margin: 0; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: 297mm; height: 210mm; background: #ffffff; }
  body {
    font-family: "Inter", sans-serif;
    color: #1a1512;
    padding: 22mm 18mm;
    display: flex;
    flex-direction: column;
  }
  .head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    border-bottom: 0.4pt solid #d6cbb9;
    padding-bottom: 3mm;
  }
  .head h1 { font-family: "Fraunces", Georgia, serif; font-weight: 600; font-size: 13pt; letter-spacing: .02em; }
  .head .meta { font-family: "JetBrains Mono", monospace; font-size: 6.6pt; letter-spacing: .1em; color: #6f6659; }
  .sheet { display: flex; gap: 20mm; justify-content: center; align-items: center; margin-top: 12mm; flex: 1; }
  .face { display: flex; flex-direction: column; gap: 3.5mm; }
  .face .label { font-family: "JetBrains Mono", monospace; font-size: 6.4pt; letter-spacing: .18em; color: #6f6659; }
  .face .url { font-family: "JetBrains Mono", monospace; font-size: 5.2pt; letter-spacing: .02em; color: #9c9184; margin-top: -1.5mm; }
  .face .frame { position: relative; width: 96mm; height: 61mm; }
  .face img { display: block; width: 96mm; height: 61mm; }
  /* Crop marks sit 3 mm outside the trim, i.e. on the bleed edge. */
  .marks { position: absolute; inset: 3mm; }
  .marks .m { position: absolute; background: #1a1512; }
  .marks .m-tl, .marks .m-tr { top: 0; width: 4mm; height: .25pt; }
  .marks .m-bl, .marks .m-br { bottom: 0; width: 4mm; height: .25pt; }
  .marks .m-tl, .marks .m-bl { left: -7mm; }
  .marks .m-tr, .marks .m-br { right: -7mm; }
  .marks .m-tl::before, .marks .m-bl::before,
  .marks .m-tr::before, .marks .m-br::before {
    content: ""; position: absolute; width: .25pt; height: 4mm;
  }
  .marks .m-tl::before, .marks .m-tr::before { top: 0; }
  .marks .m-bl::before, .marks .m-br::before { bottom: 0; }
  .marks .m-tl::before, .marks .m-bl::before { left: 0; }
  .marks .m-tr::before, .marks .m-br::before { right: 0; }
  .foot {
    margin-top: 8mm;
    border-top: 0.4pt solid #d6cbb9;
    padding-top: 3mm;
    display: flex;
    justify-content: space-between;
    font-family: "JetBrains Mono", monospace;
    font-size: 6pt;
    letter-spacing: .08em;
    color: #6f6659;
  }
</style></head>
<body>
  <div class="head">
    <h1>${brand.wordmark} ${brand.descriptor} — ${card.name}</h1>
    <div class="meta">${card.title}${card.phone ? " · " + card.phone : ""}</div>
  </div>
  <div class="sheet">
    <div class="face">
      <div class="label">FRONT / MẶT TRƯỚC</div>
      <div class="frame"><img src="${src(frontPng)}" alt="front">${marks("front")}</div>
    </div>
    <div class="face">
      <div class="label">BACK / MẶT SAU</div>
      <div class="frame"><img src="${src(backPng)}" alt="back">${marks("back")}</div>
      <div class="url">QR → ${qrUrl}</div>
    </div>
  </div>
  <div class="foot">
    <span>TRIM 90 × 55 mm · BLEED 3 mm · 300 dpi</span>
    <span>${brand.siteLabel} · ${slug}${theme === "dark" ? " · DARK · QR TILE = KNOCKOUT" : ""}</span>
  </div>
</body></html>`;
}

/** Two faces on a neutral ground — the image to send someone for approval. */
function previewHtml({ brand, card, theme, frontPng, backPng }) {
  const src = (file) => pathToFileURL(file).href;
  return `<!doctype html>
<html><head><meta charset="utf-8"><title>EPIC card preview</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 1960px; height: 980px; background: ${theme === "dark" ? "#d9d2c6" : "#efe9dd"};
    font-family: "Inter", sans-serif; color: #1a1512;
    padding: 74px 90px 0;
  }
  .head { display: flex; align-items: baseline; justify-content: space-between; }
  h1 { font-family: "Fraunces", Georgia, serif; font-weight: 400; font-size: 54px; letter-spacing: -0.01em; }
  .meta { font-family: "JetBrains Mono", monospace; font-size: 19px; letter-spacing: .14em; color: #6f6659; }
  .row { display: flex; gap: 60px; margin-top: 92px; }
  figure { display: flex; flex-direction: column; gap: 26px; }
  .frame {
    width: 860px; height: 546px; overflow: hidden;
    box-shadow: 0 26px 54px rgba(26, 21, 18, .17), 0 2px 6px rgba(26, 21, 18, .08);
  }
  .frame img { display: block; width: 100%; height: 100%; }
  figcaption { font-family: "JetBrains Mono", monospace; font-size: 19px; letter-spacing: .18em; color: #6f6659; }
</style></head>
<body>
  <div class="head">
    <h1>${card.name}</h1>
    <div class="meta">${brand.siteLabel} · 90 × 55 MM${theme === "dark" ? " · DARK" : ""}</div>
  </div>
  <div class="row">
    <figure><div class="frame"><img src="${src(frontPng)}" alt="front"></div><figcaption>FRONT</figcaption></figure>
    <figure><div class="frame"><img src="${src(backPng)}" alt="back"></div><figcaption>BACK</figcaption></figure>
  </div>
</body></html>`;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const config = readJson(path.join(here, "cards.json"));
  const entries = Object.entries(config.cards || {});

  if (args.list || entries.length === 0) {
    if (entries.length === 0) throw new Error("cards.json has no cards yet.");
    for (const [slug, card] of entries) {
      console.log(`${slug.padEnd(14)} ${card.name} — ${card.title}${card.placeholder ? "  [placeholder]" : ""}`);
    }
    return;
  }

  if (!fs.existsSync(CHROME)) {
    throw new Error(`Chrome not found at ${CHROME}. Set CHROME_BIN to a Chromium binary.`);
  }
  if (!fs.existsSync(path.join(here, "fonts.css"))) {
    throw new Error("fonts.css is missing — run: node scripts/name-cards/fetch-fonts.mjs");
  }
  if (!fs.existsSync(path.join(here, "assets/epic-wordmark.png"))) {
    throw new Error(
      "assets/epic-wordmark.png is missing — run: python3 scripts/name-cards/prepare-logo.py",
    );
  }
  if (!fs.existsSync(path.join(here, "assets/epic-badge.png"))) {
    throw new Error(
      "assets/epic-badge.png is missing — run: python3 scripts/name-cards/prepare-logo.py",
    );
  }

  const template = fs.readFileSync(path.join(here, "card.html"), "utf8");
  const tmpDir = path.join(here, ".tmp");
  fs.mkdirSync(tmpDir, { recursive: true });

  const selected = args.card ? entries.filter(([slug]) => slug === args.card) : entries;
  if (selected.length === 0) {
    throw new Error(`No card "${args.card}". Known: ${entries.map(([slug]) => slug).join(", ")}`);
  }

  const summary = [];

  for (const [slug, card] of selected) {
    const { errors, warnings } = validateCard(config.brand, slug, card);
    if (errors.length) throw new Error(`${slug}: ${errors.join("; ")}`);
    for (const warning of warnings) console.warn(`! ${slug}: ${warning}`);
    if (card.placeholder) {
      console.warn(`! ${slug}: placeholder contact details — replace them before printing.`);
    }

    const qrUrl = `${config.brand.siteUrl}/?utm_source=namecard&utm_campaign=${encodeURIComponent(slug)}`;
    const qr = buildQr(qrUrl);
    const labels = LABELS[card.lang || "vi"];
    const theme = args.theme || card.theme || "light";

    const outDir = path.join(
      repoRoot,
      "outputs/name-cards",
      theme === "dark" ? `${slug}-dark` : slug,
    );
    fs.mkdirSync(outDir, { recursive: true });

    const faces = {};
    for (const side of ["front", "back"]) {
      const data = {
        brand: config.brand,
        card,
        side,
        theme,
        guides: args.guides,
        labels,
        qrSvg: side === "back" ? qr.svg : "",
      };

      const htmlPath = path.join(tmpDir, `${slug}-${theme}-${side}.html`);
      fs.writeFileSync(
        htmlPath,
        template.replace("__CARD_DATA__", JSON.stringify(data).replace(/</g, "\\u003c")),
        "utf8",
      );

      const pngPath = path.join(outDir, `${side}.png`);
      chromeScreenshot(
        htmlPath,
        pngPath,
        ART.width,
        ART.height,
        path.join(tmpDir, `chrome-${slug}-${theme ?? "light"}-${side}`),
      );

      const size = pngSize(pngPath);
      if (size.width !== ART.width || size.height !== ART.height) {
        throw new Error(`${slug}/${side}: expected ${ART.width}×${ART.height}, got ${size.width}×${size.height}`);
      }
      faces[side] = pngPath;
    }

    const qrCheck = verifyQr(faces.back);
    if (qrCheck.status === "ok" && qrCheck.payload !== qrUrl) {
      throw new Error(`${slug}: QR decodes to "${qrCheck.payload}" but should be "${qrUrl}"`);
    }
    if (qrCheck.status === "failed") {
      throw new Error(`${slug}: the QR in back.png does not decode. Fix before printing.`);
    }

    // Proof sheet (PDF) + approval preview (PNG).
    const proofHtml = path.join(tmpDir, `${slug}-${theme}-proof.html`);
    fs.writeFileSync(proofHtml, proofSheet({ brand: config.brand, card, slug, theme, qrUrl, frontPng: faces.front, backPng: faces.back }), "utf8");
    const pdfPath = path.join(outDir, "proof.pdf");
    chromePdf(proofHtml, pdfPath, path.join(tmpDir, `chrome-${slug}-${theme}-pdf`));

    const previewPath = path.join(tmpDir, `${slug}-${theme}-preview.html`);
    fs.writeFileSync(previewPath, previewHtml({ brand: config.brand, card, theme, frontPng: faces.front, backPng: faces.back }), "utf8");
    const previewPng = path.join(outDir, "preview.png");
    chromeScreenshot(previewPath, previewPng, 1960, 980, path.join(tmpDir, `chrome-${slug}-${theme}-preview`));

    summary.push({
      slug,
      name: card.name,
      theme,
      qrVersion: qr.version,
      qrModules: qr.modules,
      moduleMm: qr.moduleMm,
      qrCheck: qrCheck.status,
      outDir,
    });
  }

  console.log("");
  for (const row of summary) {
    const qrNote = `QR v${row.qrVersion} · ${row.moduleMm.toFixed(2)} mm/module · ${row.qrCheck}`;
    console.log(`${row.slug.padEnd(14)} ${row.name}`);
    console.log(`${"".padEnd(15)}${qrNote}`);
    console.log(`${"".padEnd(15)}${row.outDir}`);
  }
  if (summary.some((row) => row.moduleMm < 0.5)) {
    console.log("\n! QR modules under 0.5 mm — shorten the slug or enlarge the QR before printing.");
  }

  // Chrome profiles are ~30 MB per card and are only needed while rendering.
  if (!args.keepTmp) fs.rmSync(tmpDir, { recursive: true, force: true });
}

main();
