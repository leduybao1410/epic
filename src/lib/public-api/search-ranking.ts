export type SearchDocument = {
  id: string;
  type: string;
  title: string;
  keywords: string[];
  body: string;
};

export type RankedSearchDocument = SearchDocument & { score: number; matchedTerms: string[] };

/** Shortest term that is allowed to match a word prefix. Two-letter prefixes
 *  ("ca") match too much of the catalogue to be useful. */
const PREFIX_MIN_LENGTH = 3;

export function normalizeSearchText(value: string): string {
  return value
    .toLocaleLowerCase()
    .replace(/đ/g, "d")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .replace(/-/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function termsFor(query: string): string[] {
  const normalized = normalizeSearchText(query);
  const terms = new Set<string>();
  if (normalized.length >= 2) terms.add(normalized);
  for (const term of normalized.split(" ")) if (term.length >= 2) terms.add(term);
  const aliases: Array<[string, string]> = [
    ["ca phe", "coffee"], ["coffee", "ca phe"], ["cafe", "coffee"],
    ["vietnamese filter", "phin"], ["phin", "vietnamese filter"],
    ["pour over", "pourover"], ["pourover", "pour over"],
    ["cold brew", "coldbrew"], ["coldbrew", "cold brew"],
    ["decaffeinated", "decaf"], ["decaf", "decaffeinated"],
  ];
  for (const [phrase, alias] of aliases) {
    if (normalized === phrase || (" " + normalized + " ").includes(" " + phrase + " ")) terms.add(normalizeSearchText(alias));
  }
  return [...terms];
}

function fieldScore(
  text: string,
  query: string,
  terms: string[],
  weight: number,
  prefix: boolean,
): number {
  const normalized = normalizeSearchText(text);
  if (!normalized) return 0;
  const words = new Set(normalized.split(" "));
  let score = normalized === query ? weight * 8 : 0;
  if (query.length >= 2 && (` ${normalized} `).includes(` ${query} `)) score += weight * 5;
  for (const term of terms) {
    if (words.has(term)) {
      score += weight * Math.min(3, 1 + term.length / 8);
      continue;
    }
    // Opt-in prefix matching for incremental search UIs (the header dialog):
    // "robust" → Robusta, "eth" → Ethiopia. Weighted below an exact word hit
    // so complete matches always outrank partial ones. Left off by default so
    // the public API keeps its strict, deterministic matching.
    if (prefix && term.length >= PREFIX_MIN_LENGTH && [...words].some((word) => word.startsWith(term))) {
      score += weight * 0.6;
    }
  }
  return score;
}

export type SearchRankOptions = {
  /** Allow a query term to match the start of a word. Default false. */
  prefix?: boolean;
};

export function rankSearchDocuments<T extends SearchDocument>(
  documents: T[],
  query: string,
  options: SearchRankOptions = {},
): Array<T & { score: number; matchedTerms: string[] }> {
  const normalized = normalizeSearchText(query);
  const terms = termsFor(query);
  const prefix = options.prefix === true;
  if (terms.length === 0) return [];

  return documents
    .map((document) => {
      const title = normalizeSearchText(document.title);
      const keywords = document.keywords.map(normalizeSearchText).join(" ");
      const body = normalizeSearchText(document.body);
      const score = fieldScore(document.title, normalized, terms, 10, prefix)
        + fieldScore(keywords, normalized, terms, 5, prefix)
        + fieldScore(document.body, normalized, terms, 1, prefix);
      const haystack = title + " " + keywords + " " + body;
      const haystackWords = new Set(haystack.split(" "));
      const matchedTerms = terms.filter((term) =>
        (` ${haystack} `).includes(` ${term} `)
        || (prefix && term.length >= PREFIX_MIN_LENGTH
          && [...haystackWords].some((word) => word.startsWith(term))),
      );
      return { ...document, score, matchedTerms };
    })
    .filter((document) => document.score > 0)
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
}
