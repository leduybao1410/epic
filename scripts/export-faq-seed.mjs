#!/usr/bin/env node
/**
 * Exports the localized FAQ dictionaries into the seed file consumed by the
 * `epic-support-faq` WordPress plugin.
 *
 * The plugin owns the FAQ records after the first import; this script only
 * produces the baseline that migration starts from. Re-running it is safe: the
 * import endpoint keys on `group` + item index and only fills empty rows unless
 * `overwrite` is requested.
 *
 * Usage: node scripts/export-faq-seed.mjs
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const websiteRoot = join(here, "..");
const repoRoot = join(websiteRoot, "..", "..");
const outputPath = join(repoRoot, "wordpress-plugins", "epic-support-faq", "data", "seed-faqs.json");

const LOCALES = ["vi", "en", "ru", "hi", "zh", "ko", "ja"];
const GROUPS = ["home", "coffee", "visit", "contact", "roastery", "wholesale"];

const dictionaries = Object.fromEntries(
  LOCALES.map((locale) => [
    locale,
    JSON.parse(readFileSync(join(websiteRoot, "src", "locales", `${locale}.json`), "utf8")),
  ]),
);

const lengths = new Map();
for (const group of GROUPS) {
  lengths.set(group, Math.max(...LOCALES.map((locale) => dictionaries[locale].faq?.[group]?.items?.length ?? 0)));
}

const items = [];
for (const group of GROUPS) {
  for (let index = 0; index < lengths.get(group); index += 1) {
    const translations = {};
    for (const locale of LOCALES) {
      const item = dictionaries[locale].faq?.[group]?.items?.[index];
      if (!item || typeof item.question !== "string" || typeof item.answer !== "string") continue;
      const question = item.question.trim();
      const answer = item.answer.trim();
      if (!question || !answer) continue;
      translations[locale] = { question, answer };
    }
    if (!Object.keys(translations).length) continue;
    items.push({ key: `${group}-${index + 1}`, group, position: index + 1, translations });
  }
}

const payload = {
  version: 1,
  generatedAt: new Date().toISOString(),
  groups: GROUPS,
  locales: LOCALES,
  items,
};

mkdirSync(dirname(outputPath), { recursive: true });
writeFileSync(outputPath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");

const complete = items.filter((item) => LOCALES.every((locale) => item.translations[locale])).length;
console.log(`Wrote ${items.length} FAQ records to ${outputPath}`);
console.log(`${complete} complete in all ${LOCALES.length} locales; ${items.length - complete} missing at least one locale.`);
