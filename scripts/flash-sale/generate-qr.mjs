#!/usr/bin/env node
/**
 * Renders the flash-sale QR codes used by the homepage banner
 * (src/components/FlashSaleBanner.tsx).
 *
 * One SVG per locale, each encoding the absolute product-detail URL on the
 * live storefront, so the asset also works when the banner is screenshotted,
 * printed, or shown from a preview host. Re-run this whenever the product
 * slug or the domain changes:
 *
 *   node scripts/flash-sale/generate-qr.mjs
 *
 * (`qrcode` is the devDependency the name-card renderer already uses.)
 * The output lives in public/assets/flash-sale/ and is committed.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import QRCode from "qrcode";

const ORIGIN = "https://epicroastery.coffee";
const SLUG = "kenya-kiambu-kiratina";
const LOCALES = ["vi", "en", "ru", "hi", "zh", "ko", "ja"];

const outDir = path.join(process.cwd(), "public", "assets", "flash-sale");
await mkdir(outDir, { recursive: true });

for (const locale of LOCALES) {
  const url = `${ORIGIN}/${locale}/coffee/${SLUG}`;
  const svg = await QRCode.toString(url, {
    type: "svg",
    margin: 1,
    width: 216,
    errorCorrectionLevel: "M",
    // Brand ink on white: maximum contrast, so the code scans from a screen
    // or a printed banner without the orange background bleeding in.
    color: { dark: "#1a1512", light: "#ffffff" },
  });
  await writeFile(path.join(outDir, `qr-${locale}.svg`), svg, "utf8");
  console.log(`${locale}\t${url}`);
}
