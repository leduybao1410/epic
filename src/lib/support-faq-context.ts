/**
 * Pure projections for the administrator-managed FAQ context bundle.
 *
 * Kept free of `server-only` and fetch so the mapping, ranking and fallback
 * rules can be unit-tested without a WordPress instance.
 */

export type FaqBundleItem = {
  id: number;
  group: string;
  question: string;
  answer: string;
  site: boolean;
  bot: boolean;
};

export type FaqBundle = {
  version: string;
  lang: string;
  generated_at: string | null;
  groups: { id: string; count: number }[];
  items: FaqBundleItem[];
  item_count: number;
  bytes: number;
  truncated: boolean;
  max_items?: number;
  max_bytes?: number;
};

export type FaqCatalogItem = { question: string; answer: string };
export type FaqCatalog = { count: number; groups: { id: string; items: FaqCatalogItem[] }[] };

export const SITE_FAQ_GROUPS = ["general", "coffee", "visit", "contact", "roastery", "wholesale"] as const;

const GROUP_PATHS: Record<string, string> = {
  home: "",
  general: "",
  assistant: "contact",
  coffee: "coffee",
  visit: "visit",
  contact: "contact",
  roastery: "roastery",
  wholesale: "wholesale",
};

/**
 * The public FAQ catalogue has always called the homepage group `general`,
 * while the administrator module stores it as `home`. Normalise in one place
 * so the bundle, the visible section and the public API cannot drift.
 */
export function normalizedFaqGroup(group: string | undefined): string {
  return group === "home" ? "general" : group ?? "";
}

function bundleGroupFor(siteGroup: string): string {
  return siteGroup === "general" ? "home" : siteGroup;
}

const QUESTION_LIMIT = 300;
const ANSWER_LIMIT = 2000;

/** @param {unknown} value */
export function parseFaqBundle(value: unknown): FaqBundle | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (typeof record.version !== "string" || !record.version) return null;
  if (!Array.isArray(record.items)) return null;
  const items: FaqBundleItem[] = [];
  for (const raw of record.items) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const item = raw as Record<string, unknown>;
    if (typeof item.id !== "number" || typeof item.group !== "string") return null;
    if (typeof item.question !== "string" || typeof item.answer !== "string") return null;
    if (!item.question.trim() || !item.answer.trim()) return null;
    if (item.question.length > QUESTION_LIMIT || item.answer.length > ANSWER_LIMIT) return null;
    items.push({
      id: item.id,
      group: item.group,
      question: item.question,
      answer: item.answer,
      site: item.site !== false,
      bot: item.bot !== false,
    });
  }
  return {
    version: record.version,
    lang: typeof record.lang === "string" ? record.lang : "en",
    generated_at: typeof record.generated_at === "string" ? record.generated_at : null,
    groups: Array.isArray(record.groups)
      ? record.groups.flatMap((group) => {
          if (!group || typeof group !== "object") return [];
          const entry = group as Record<string, unknown>;
          return typeof entry.id === "string" && typeof entry.count === "number" ? [{ id: entry.id, count: entry.count }] : [];
        })
      : [],
    items,
    item_count: typeof record.item_count === "number" ? record.item_count : items.length,
    bytes: typeof record.bytes === "number" ? record.bytes : 0,
    truncated: record.truncated === true,
    max_items: typeof record.max_items === "number" ? record.max_items : undefined,
    max_bytes: typeof record.max_bytes === "number" ? record.max_bytes : undefined,
  };
}

/**
 * Merges a WordPress bundle over the shipped FAQ dictionary group by group, so
 * a page whose group has not been migrated or fully translated keeps its
 * static section instead of disappearing.
 */
export function catalogFromBundle(bundle: FaqBundle, staticCatalog: FaqCatalog): FaqCatalog {
  const mapped = staticCatalog.groups.map((group) => {
    const items = bundle.items
      .filter((item) => item.group === bundleGroupFor(group.id) && item.site)
      .map(({ question, answer }) => ({ question, answer }));
    return { id: group.id, items: items.length ? items : group.items };
  });
  return { count: mapped.reduce((total, group) => total + group.items.length, 0), groups: mapped };
}

/** @param {FaqCatalog} catalog @param {string} id */
export function faqGroupItems(catalog: FaqCatalog, id: string): FaqCatalogItem[] {
  const target = id === "home" ? "general" : id;
  return catalog.groups.find((group) => group.id === target)?.items ?? [];
}

/** @param {string} group @param {string} lang */
export function faqGroupUrl(group: string, lang: string): string {
  const path = GROUP_PATHS[group] ?? "";
  return `/${lang}${path ? `/${path}` : ""}`;
}

export type ChatFaqItem = { question: string; answer: string; url?: string; group?: string };

/** Flattens the static catalogue for the chat route when WordPress is unavailable. */
export function chatItemsFromCatalog(catalog: FaqCatalog, lang: string): ChatFaqItem[] {
  return catalog.groups.flatMap((group) => group.items.map((item) => ({ ...item, group: group.id, url: faqGroupUrl(group.id, lang) })));
}

/** Flattens the bundle for the chat route, honouring the per-FAQ bot flag. */
export function chatItemsFromBundle(bundle: FaqBundle, lang: string): ChatFaqItem[] {
  return bundle.items
    .filter((item) => item.bot)
    .map((item) => ({ question: item.question, answer: item.answer, group: item.group, url: faqGroupUrl(item.group, lang) }));
}

/**
 * Keeps the bot at least as knowledgeable as the shipped dictionary: a group
 * that has no bundled items yet (for example `contact`, still awaiting five
 * translations) is filled from the static catalogue.
 */
export function mergeChatFaqs(bundled: ChatFaqItem[], fallback: ChatFaqItem[]): ChatFaqItem[] {
  const groups = new Set(bundled.map((item) => normalizedFaqGroup(item.group)).filter(Boolean));
  return [...bundled, ...fallback.filter((item) => item.group && !groups.has(normalizedFaqGroup(item.group)))];
}

function terms(value: string): string[] {
  return normalize(value)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 1);
}

function normalize(value: string): string {
  return value.toLocaleLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

/** Keyword relevance, unchanged from the previous implementation. */
export function rankChatFaqs(items: ChatFaqItem[], query: string): ChatFaqItem[] {
  const words = terms(query);
  if (!words.length) return [];
  return items
    .map((item) => ({
      item,
      score: words.reduce(
        (score, word) =>
          score +
          (normalize(item.question).includes(word) ? 3 : 0) +
          (normalize(item.answer).includes(word) ? 1 : 0),
        0,
      ),
    }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .map(({ item }) => item);
}

/**
 * Relevance first, then the rest of the bundle in editorial order. The tail is
 * what n8n drops when the prompt budget is exceeded, so the least relevant
 * FAQs disappear first while the model still sees the whole catalogue for
 * paraphrases.
 */
export function orderChatFaqs(items: ChatFaqItem[], query: string, limit = 40): ChatFaqItem[] {
  const ranked = rankChatFaqs(items, query);
  const seen = new Set(ranked);
  return [...ranked, ...items.filter((item) => !seen.has(item))].slice(0, limit);
}

/**
 * The bundle is the full catalogue (pages render all of it); the chat request
 * carries only what fits the model's 20,000-byte prompt next to store facts and
 * history. Relevance ordering means the cut always happens at the tail.
 */
export function capChatFaqs(items: ChatFaqItem[], maxBytes = 9000): ChatFaqItem[] {
  const out: ChatFaqItem[] = [];
  let bytes = 0;
  for (const item of items) {
    const size = new TextEncoder().encode(JSON.stringify(item)).length + 1;
    if (out.length && bytes + size > maxBytes) break;
    out.push(item);
    bytes += size;
  }
  return out;
}
