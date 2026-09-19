#!/usr/bin/env node
/**
 * Locale builder + key-parity checker.
 *
 * Translations live as small, section-sized JSON parts under
 * `scripts/i18n/parts/<locale>/*.json`. This script merges them (in filename
 * order, shallow-by-section with nested object merge; arrays replace) into
 * `src/locales/<locale>.json`, then reports key parity against the English
 * source of truth so a missing translation is visible rather than silent.
 *
 * Only translated keys are written — an untranslated key is simply absent and
 * `src/i18n/locales.ts` falls back to English at runtime. Run with:
 *   node scripts/i18n/build.mjs            # every locale with a parts dir
 *   node scripts/i18n/build.mjs ru         # one locale
 *   REPORT_MISSING=1 node scripts/i18n/build.mjs ru
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const localesDir = join(root, "src", "locales");
const partsRoot = join(root, "scripts", "i18n", "parts");

const en = JSON.parse(readFileSync(join(localesDir, "en.json"), "utf8"));

const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);

function deepMerge(base, over) {
  if (Array.isArray(base) || Array.isArray(over)) return over === undefined ? base : over;
  if (isObj(base) && isObj(over)) {
    const out = { ...base };
    for (const [k, v] of Object.entries(over)) out[k] = k in out ? deepMerge(base[k], v) : v;
    return out;
  }
  return over === undefined ? base : over;
}

function flatKeys(obj, prefix = "") {
  return Object.entries(obj).flatMap(([k, v]) =>
    isObj(v) ? flatKeys(v, `${prefix}${k}.`) : [`${prefix}${k}`],
  );
}

const requested = process.argv[2];
const locales = requested
  ? [requested]
  : existsSync(partsRoot)
    ? readdirSync(partsRoot).filter((d) => existsSync(join(partsRoot, d)))
    : [];

if (locales.length === 0) {
  console.log("No parts directories found under scripts/i18n/parts/.");
  process.exit(0);
}

let failed = false;
for (const locale of locales) {
  const dir = join(partsRoot, locale);
  const files = readdirSync(dir).filter((f) => f.endsWith(".json")).sort();
  let dict = {};
  for (const file of files) {
    const part = JSON.parse(readFileSync(join(dir, file), "utf8"));
    dict = deepMerge(dict, part);
  }

  // Only translated content is written; English fallback happens at runtime.
  writeFileSync(join(localesDir, `${locale}.json`), `${JSON.stringify(dict, null, 2)}\n`);

  const enKeys = flatKeys(en);
  const localeKeys = flatKeys(dict);
  const missing = enKeys.filter((k) => !localeKeys.includes(k));
  // `products.<slug>.*` is an intentional superset of the English baseline —
  // product copy is authored per-locale (see src/lib/product-copy.ts) and the
  // English file doesn't carry every product field. Exclude it from the
  // "unknown key" check so a typo elsewhere still fails loudly.
  const extra = localeKeys.filter((k) => !enKeys.includes(k) && !k.startsWith("products."));
  const productExtra = localeKeys.filter((k) => !enKeys.includes(k) && k.startsWith("products."));
  console.log(
    `${locale}: ${files.length} part(s) → ${localeKeys.length}/${enKeys.length} keys ` +
      `(${Math.round((localeKeys.length / enKeys.length) * 100)}% translated), ` +
      `missing ${missing.length}, extra ${extra.length} (+${productExtra.length} product-copy keys)`,
  );
  if (extra.length) {
    failed = true;
    console.log(`  ! unknown keys: ${extra.slice(0, 20).join(", ")}`);
  }
  if (process.env.REPORT_MISSING && missing.length) {
    console.log(`  missing: ${missing.join(", ")}`);
  }
}

process.exit(failed ? 1 : 0);
