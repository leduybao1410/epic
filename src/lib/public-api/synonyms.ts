import "server-only";

/**
 * Tiny EN/VI synonym layer for the public search endpoint. Deliberately not
 * an NLP model — it just widens a keyword query to coffee-domain equivalents
 * so a bot asked for "cà phê sữa robusta" or "robusta for phin" still matches
 * the right catalog entries. All matching is done on diacritic-stripped,
 * lowercased text (see `normalize`), so the accented and unaccented spellings
 * people actually type both work.
 */

/** Each inner array is a set of interchangeable terms — any one expands to
 *  the others. Keep terms lowercase + diacritic-free where it matters;
 *  `normalize` is applied at match time regardless. */
const SYNONYM_GROUPS: string[][] = [
  ["coffee", "ca phe", "cafe", "cà phê", "caphe"],
  ["robusta", "ro", "rô", "rob"],
  ["arabica", "ara", "a"],
  ["blend", "mix", "pha tron", "tron", "house blend"],
  ["roast", "rang", "roasted", "rang xay", "roastery"],
  ["ground", "xay", "bot", "ground coffee"],
  ["whole bean", "hat", "nguyen hat", "hat nguyen", "wholebean"],
  ["phin", "vietnamese filter", "filter", "pheu", "pha phin"],
  ["pour over", "pourover", "pour-over", "v60", "drip"],
  ["cold brew", "coldbrew", "cold-brew", "u lanh", "cold"],
  ["espresso", "may", "espresso blend", "ep"],
  ["decaf", "khu caffeine", "khong caffeine", "decaffeinated"],
  ["single origin", "nguyen chat", "don vung", "single-origin"],
  ["specialty", "dac san", "speciality", "speciality coffee"],
  ["natural", "tu nhien", "say kho", "sun dried", "sundried"],
  ["honey", "mat ong", "mat", "honey process"],
  ["washed", "uot", "rua", "fully washed", "wet"],
  ["vietnam", "viet nam", "vn", "vietnamese"],
  ["ethiopia", "ethiopian", "yirgacheffe", "konga"],
  ["peru", "cajamarca", "jaen"],
  ["brazil", "brazilian", "rodomunho"],
  ["colombia", "colombian", "pink bourbon"],
  ["kenya", "nyeri"],
  ["bold", "strong", "dam", "manh", "dậm"],
  ["sweet", "ngot", "ngọt"],
  ["chocolate", "choco", "cacao", "so-co-la"],
  ["nutty", "nut", "hat dẻ", "hazelnut"],
  ["citrus", "citrusy", "cam", "chanh", "lime", "lemon"],
  ["fruity", "fruit", "trai cay", "berry"],
  ["everyday", "hang ngay", "daily"],
  ["signature", "dac trung", "chu ky"],
];

/** term -> every equivalent term (including itself). */
const EXPANSION: Map<string, Set<string>> = (() => {
  const map = new Map<string, Set<string>>();
  for (const group of SYNONYM_GROUPS) {
    const normalized = group.map(normalize);
    for (const term of normalized) {
      const set = map.get(term) ?? new Set<string>();
      for (const other of normalized) set.add(other);
      map.set(term, set);
    }
  }
  return map;
})();

/** Lowercase, strip diacritics, collapse whitespace — "Cà Phê" -> "ca phe". */
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s-]/g, " ")
    .replace(/-/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Expand a free-text query into the set of terms to look for: the normalized
 * query as a whole, each token, and every synonym of each token. Multi-word
 * matches still work because the full normalized query is included.
 */
export function expandQuery(query: string): string[] {
  const normalized = normalize(query);
  if (!normalized) return [];
  const terms = new Set<string>([normalized]);
  for (const token of normalized.split(" ")) {
    if (token.length < 2) continue;
    terms.add(token);
    const synonyms = EXPANSION.get(token);
    if (synonyms) for (const s of synonyms) terms.add(s);
  }
  return Array.from(terms);
}

/**
 * Score a haystack against expanded query terms: a whole-query substring hit
 * is worth 5, an individual term substring hit 1 (longer terms score higher
 * so "single origin" beats a stray "a"). Returns 0 when nothing matched.
 */
export function scoreMatch(haystack: string, terms: string[]): number {
  const normalizedHaystack = normalize(haystack);
  if (!normalizedHaystack || terms.length === 0) return 0;
  let score = 0;
  const [whole] = terms;
  if (whole && whole.length >= 3 && normalizedHaystack.includes(whole)) score += 5;
  for (const term of terms) {
    if (term.length < 2) continue;
    if (normalizedHaystack.includes(term)) score += 1 + Math.min(term.length / 10, 2);
  }
  return score;
}
