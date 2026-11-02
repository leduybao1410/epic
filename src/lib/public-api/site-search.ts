import "server-only";
import type { Locale } from "@/i18n/types";
import { SITE_URL } from "@/lib/seo";
import { getAllPosts } from "@/lib/news";
import { getProducts } from "@/lib/products";
import { localizedProductCopy } from "@/lib/product-copy";
import { getTranslations, t } from "@/i18n/locales";
import { loadFaqCatalog } from "@/lib/support-faq-source";
import { buildStoreInfo } from "@/lib/public-api/store";
import { buildCafeMenu } from "@/lib/public-api/menu";
import { toPublicCoffee } from "@/lib/public-api/coffee";
import { PublicApiError } from "@/lib/public-api/core";
import { rankSearchDocuments, type SearchDocument } from "@/lib/public-api/search-ranking";
import { siteSearchPath } from "@/lib/search-paths";

export const SITE_SEARCH_TYPES = ["coffee", "news", "faq", "store", "service", "menu"] as const;
export type SiteSearchType = (typeof SITE_SEARCH_TYPES)[number];
const MAX_QUERY = 300;
const MAX_LIMIT = 20;
const MAX_CONTENT = 12_000;

type SiteDocument = SearchDocument & {
  url: string;
  /** Locale-prefixed relative path — what the in-app header search navigates to. */
  path: string;
  snippet: string;
  content: string;
  metadata: Record<string, unknown>;
};

function textOf(value: unknown): string {
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return value.map(textOf).filter(Boolean).join(" ");
  if (value && typeof value === "object") return Object.values(value).map(textOf).filter(Boolean).join(" ");
  return "";
}

function makeDocument(input: Omit<SiteDocument, "keywords" | "body" | "url"> & { keywords?: string[]; body?: string }): SiteDocument {
  return { ...input, keywords: input.keywords ?? [], body: input.body ?? input.content, url: `${SITE_URL}${input.path}` };
}

async function loadSource(type: SiteSearchType, lang: Locale): Promise<SiteDocument[]> {
  if (type === "coffee") {
    const beans = await getProducts(); // Live prices and stock remain uncached.
    return beans.flatMap((bean) => {
      const dict = getTranslations(lang);
      const coffee = toPublicCoffee(bean, lang);
      const copy = localizedProductCopy(bean, dict, undefined, lang);
      const id = `coffee:${bean.slug}`;
      const metadata = {
        slug: bean.slug,
        inStock: coffee.inStock,
        priceCurrency: "VND",
        pricesVnd: coffee.pricing.packs.map((pack) => pack.priceVnd),
      };
      const path = siteSearchPath("coffee", id, metadata, lang);
      if (!path) return [];
      const content = [copy.description.join(" "), copy.excerpt.join(" "), coffee.notes].join(" ");
      return [makeDocument({
        id, type, title: coffee.name,
        keywords: [
          coffee.origin,
          coffee.tag,
          ...coffee.country,
          ...coffee.region,
          ...coffee.process,
          ...coffee.variety,
          ...coffee.brewMethods,
          ...coffee.elevation,
          // Raw catalogue copy stays searchable when a locale override
          // replaces the display text (e.g. translated tasting notes), plus
          // the slug and the translated tier label people actually read.
          bean.name,
          bean.notes,
          bean.slug,
          t(dict, `coffee.filters.${bean.tag}`, bean.tag),
          coffee.pricing.packs.map((p) => p.priceVnd).join(" "),
        ],
        body: content, content: coffee.name + ". Origin: " + coffee.origin + ". Notes: " + coffee.notes + ". " + copy.description.join(" ") + " " + copy.excerpt.join(" ") + " Prices VND: " + coffee.pricing.packs.map((pack) => pack.weightLabel + " " + pack.priceVnd).join(", ") + ". In stock: " + (coffee.inStock ? "yes" : "no") + ".",
        snippet: content.slice(0, 500), path, metadata,
      })];
    });
  }
  if (type === "news") {
    const posts = await getAllPosts(lang);
    return posts.flatMap((post) => {
      const id = `news:${post.slug}`;
      const metadata = { slug: post.slug, category: post.category, date: post.date };
      const path = siteSearchPath("news", id, metadata, lang);
      if (!path) return [];
      const content = post.excerpt;
      const articleText = post.title + ". " + post.excerpt + " " + post.bodyHtml.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      return [makeDocument({ id, type, title: post.title, keywords: [post.category, ...post.tags], body: articleText,
        content: articleText, snippet: content.slice(0, 500), path, metadata })];
    });
  }
  if (type === "faq") {
    const faqs = await loadFaqCatalog(lang);
    return faqs.groups.flatMap((group) => group.items.flatMap((item, index) => {
      const id = `faq:${group.id}:${index}`;
      const metadata = { group: group.id, index };
      const path = siteSearchPath("faq", id, metadata, lang);
      if (!path) return [];
      const content = `${item.question} ${item.answer}`;
      return [makeDocument({ id, type, title: item.question, keywords: [group.id], body: item.answer,
        content, snippet: item.answer.slice(0, 500), path, metadata })];
    }));
  }
  if (type === "service") {
    return buildStoreInfo(lang).services.flatMap((service) => {
      const id = `service:${service.id}`;
      const metadata = { serviceId: service.id, requestPath: service.requestPath };
      const path = siteSearchPath("service", id, metadata, lang);
      if (!path) return [];
      return [makeDocument({ id, type, title: service.title, keywords: [service.tag, service.id], body: service.body,
        content: service.title + ". " + service.tag + ". " + service.body, snippet: service.body.slice(0, 500), path, metadata })];
    });
  }
  if (type === "store") {
    const store = buildStoreInfo(lang);
    const id = "store:info";
    const metadata = {};
    const path = siteSearchPath("store", id, metadata, lang);
    if (!path) return [];
    const content = textOf(store);
    return [makeDocument({ id, type, title: store.name, keywords: ["address", "hours", "shipping", "payments"], body: content,
      content, snippet: content.slice(0, 500), path, metadata })];
  }
  const menu = buildCafeMenu(lang);
  return menu.sections.flatMap((section) => section.items.flatMap((item) => {
    const id = `menu:${item.id}`;
    const metadata = { section: section.id, sectionTitle: section.title };
    const path = siteSearchPath("menu", id, metadata, lang);
    if (!path) return [];
    const content = `${section.title} ${item.name} ${item.notes}`;
    return [makeDocument({ id, type: "menu", title: item.name, keywords: [section.id, section.title], body: content,
      content: section.title + ". " + item.name + ". " + item.notes + ". " + menu.note, snippet: content.slice(0, 500), path, metadata })];
  }));
}

export async function searchSite(input: {
  query: string;
  types?: string[];
  lang: Locale;
  limit?: number;
  offset?: number;
  /** Opt-in word-prefix matching for incremental UIs (the header dialog). */
  prefix?: boolean;
}) {
  const query = input.query.trim();
  if (!query || query.length > MAX_QUERY) throw new PublicApiError(400, "invalid_query", `query must contain 1-${MAX_QUERY} characters.`);
  const types = input.types?.length ? [...new Set(input.types)] : [...SITE_SEARCH_TYPES];
  if (types.some((type) => !SITE_SEARCH_TYPES.includes(type as SiteSearchType))) throw new PublicApiError(400, "invalid_types", "types contains an unsupported content type.");
  const limit = Math.max(1, Math.min(MAX_LIMIT, Math.trunc(input.limit ?? 5)));
  const offset = Math.max(0, Math.trunc(input.offset ?? 0));
  const settled = await Promise.all(types.map(async (type) => ({ type, documents: await loadSource(type as SiteSearchType, input.lang) }))
    .map((promise, index) => promise.catch((error) => ({ type: types[index], error }))));
  const available = settled.flatMap((source) => "documents" in source ? source.documents : []);
  const failedSources = settled.filter((source) => !("documents" in source)).map((source) => source.type);
  if (available.length === 0 && failedSources.length > 0) throw new PublicApiError(503, "search_unavailable", "Search is temporarily unavailable.", 30);
  const byId = new Map(available.map((document) => [document.id, document] as const));
  const ranked = rankSearchDocuments(available, query, { prefix: input.prefix }).map((item) => {
    const document = byId.get(item.id)!;
    return { id: item.id, type: item.type, title: item.title, snippet: document.snippet.slice(0, 500), url: document.url, path: document.path,
      matchedTerms: item.matchedTerms, metadata: document.metadata };
  });
  const results = ranked.slice(offset, offset + limit);
  return { query, lang: input.lang, results, total: ranked.length, limit, offset, hasMore: offset + limit < ranked.length,
    nextOffset: offset + limit < ranked.length ? offset + limit : null, failedSources };
}

export async function fetchSiteContent(id: string, lang: Locale) {
  if (typeof id !== "string" || id.length > 240) throw new PublicApiError(400, "invalid_id", "A valid search result id is required.");
  const [type, ...parts] = id.split(":");
  if (!SITE_SEARCH_TYPES.includes(type as SiteSearchType) || parts.length === 0) throw new PublicApiError(400, "invalid_id", "A valid search result id is required.");
  const documents = await loadSource(type as SiteSearchType, lang);
  const document = documents.find((item) => item.id === id);
  if (!document) throw new PublicApiError(404, "content_not_found", "Search result content was not found.");
  const sourceContent = type === "news" ? await (async () => {
    const { getNewsDetail } = await import("@/lib/public-api/queries");
    const post = await getNewsDetail(parts[0], lang);
    return post.title + ". " + post.excerpt + " " + post.bodyHtml.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  })() : document.content;
  return { id: document.id, type: document.type, title: document.title, url: document.url, metadata: document.metadata,
    content: sourceContent.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_CONTENT), truncated: sourceContent.length > MAX_CONTENT, lang };
}
