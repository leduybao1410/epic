import "server-only";
import {
  ProductsUnavailableError,
  getProductBySlug,
  getProducts,
  getRelatedProducts,
} from "@/lib/products";
import type { Locale } from "@/i18n/types";
import { getTranslations, t } from "@/i18n/locales";
import {
  SAMPLE_BREW_LABELS_VI,
  SAMPLE_BREW_OPTIONS,
  SAMPLE_TASTE_LABELS_VI,
  SAMPLE_TASTE_OPTIONS,
  WHOLESALE_TOPIC_LABELS_VI,
  WHOLESALE_TOPIC_OPTIONS,
} from "@/lib/data";
import {
  OrderLookupApiError,
  OrderLookupConfigError,
  lookupOrder,
} from "@/lib/orderLookup";
import { PublicApiError, parsePagination } from "@/lib/public-api/core";
import { checkAgentGuard } from "@/lib/public-api/guard";
import {
  filterCoffee,
  parseCoffeeFilters,
  toPublicCoffee,
  toPublicCoffeeDetail,
  type CoffeeFilters,
  type PublicCoffee,
  type PublicCoffeeDetail,
} from "@/lib/public-api/coffee";
import { buildStoreInfo } from "@/lib/public-api/store";
import { buildCafeMenu } from "@/lib/public-api/menu";
import { buildFaqs } from "@/lib/public-api/faqs";
import { getProductReviews } from "@/lib/reviews";
import { buildProductFaq } from "@/lib/faq";
import {
  filterNews,
  loadNews,
  loadNewsPost,
  parseNewsFilters,
  toPublicNews,
  toPublicNewsDetail,
  type NewsFilters,
  type PublicNews,
  type PublicNewsDetail,
} from "@/lib/public-api/news";

/**
 * Framework-free query layer shared by the REST routes (src/app/api/public/v1)
 * and the MCP server (src/app/api/mcp). Both transports must return identical
 * data for identical inputs, so neither owns this logic.
 */

export class CatalogUnavailableError extends PublicApiError {
  constructor() {
    super(
      503,
      "catalog_unavailable",
      "The live coffee catalog is temporarily unavailable. Please try again shortly.",
    );
  }
}

async function loadCatalog() {
  try {
    return await getProducts();
  } catch (err) {
    if (err instanceof ProductsUnavailableError) throw new CatalogUnavailableError();
    throw err;
  }
}

export type CoffeeQueryResult = {
  items: PublicCoffee[];
  total: number;
  limit: number;
  offset: number;
  filters: CoffeeFilters;
};

export async function queryCoffee(
  url: URL,
  lang: Locale,
  opts?: { defaultLimit?: number; maxLimit?: number },
): Promise<CoffeeQueryResult> {
  const filters = parseCoffeeFilters(url);
  const { limit, offset } = parsePagination(url, opts);
  const beans = await loadCatalog();
  const matched = filterCoffee(beans, filters, lang);
  return {
    items: matched.slice(offset, offset + limit).map((bean) => toPublicCoffee(bean, lang)),
    total: matched.length,
    limit,
    offset,
    filters,
  };
}

export async function getCoffeeDetail(
  slug: string,
  lang: Locale,
): Promise<PublicCoffeeDetail> {
  if (!slug || slug.length > 200) {
    throw new PublicApiError(400, "invalid_slug", "A valid coffee slug is required.");
  }

  let bean;
  try {
    bean = await getProductBySlug(slug);
  } catch (err) {
    if (err instanceof ProductsUnavailableError) throw new CatalogUnavailableError();
    throw err;
  }
  if (!bean) {
    throw new PublicApiError(404, "coffee_not_found", `No coffee found with slug "${slug}".`);
  }

  // Related slugs, approved-review aggregate, and the product FAQ the page
  // renders — all best-effort, so a reviews/upstream hiccup can't fail the
  // whole product response.
  const [relatedSlugs, reviewsData] = await Promise.all([
    getRelatedProducts(bean, 4)
      .then((related) => related.map((r) => r.slug))
      .catch(() => [] as string[]),
    getProductReviews(bean.id).catch(() => ({ reviews: [], aggregate: null })),
  ]);

  const rating =
    reviewsData.aggregate && reviewsData.aggregate.reviewCount > 0
      ? { value: reviewsData.aggregate.ratingValue, count: reviewsData.aggregate.reviewCount }
      : null;

  const reviews = reviewsData.reviews.slice(0, 10).map((review) => ({
    author: review.author,
    rating: review.rating,
    title: review.title,
    body: review.content,
    date: review.createdAt.replace(" ", "T"),
  }));

  const faq = buildProductFaq(bean, lang);

  return toPublicCoffeeDetail(bean, lang, relatedSlugs, { rating, reviews, faq });
}

export function getStoreInfo(lang: Locale) {
  return buildStoreInfo(lang);
}

export function getServicesInfo(lang: Locale) {
  return buildStoreInfo(lang).services;
}

export function getCafeMenu(lang: Locale) {
  return buildCafeMenu(lang);
}

export function getFaqs(lang: Locale) {
  return buildFaqs(lang);
}

export type NewsQueryResult = {
  items: PublicNews[];
  total: number;
  limit: number;
  offset: number;
  filters: NewsFilters;
};

export async function queryNews(
  url: URL,
  lang: Locale,
  opts?: { defaultLimit?: number; maxLimit?: number },
): Promise<NewsQueryResult> {
  const filters = parseNewsFilters(url);
  const { limit, offset } = parsePagination(url, opts);
  const posts = await loadNews(lang);
  const matched = filterNews(posts, filters);
  return {
    items: matched.slice(offset, offset + limit).map((post) => toPublicNews(post, lang)),
    total: matched.length,
    limit,
    offset,
    filters,
  };
}

export async function getNewsDetail(slug: string, lang: Locale): Promise<PublicNewsDetail> {
  const post = await loadNewsPost(lang, slug);
  if (!post) {
    throw new PublicApiError(404, "news_not_found", `No article found with slug "${slug}".`);
  }
  return toPublicNewsDetail(post, lang);
}

export function getSampleOptions(lang: Locale) {
  const dict = getTranslations(lang);
  return {
    endpoint: "/api/public/v1/sample-requests",
    requiredFields: ["name", "phone", "province", "ward", "street"],
    optionalFields: ["email", "taste", "brew", "lang"],
    tastes: SAMPLE_TASTE_OPTIONS.map((o) => ({
      value: o.value,
      label: t(dict, o.labelKey, o.fallback),
      labelVi: SAMPLE_TASTE_LABELS_VI[o.value],
    })),
    brews: SAMPLE_BREW_OPTIONS.map((o) => ({
      value: o.value,
      label: t(dict, o.labelKey, o.fallback),
      labelVi: SAMPLE_BREW_LABELS_VI[o.value],
    })),
  };
}

export async function trackOrderByCode(code: string, request: Request) {
  // Tolerate a leading "#" (people/agents often type "#EPIC-XXXXXX").
  const normalized = decodeURIComponent(code ?? "")
    .trim()
    .replace(/^#+/, "")
    .toUpperCase();
  if (!normalized || !normalized.startsWith("EPIC-")) {
    throw new PublicApiError(
      400,
      "invalid_order_code",
      "Enter an order code starting with EPIC- (e.g. EPIC-ZPXE57).",
    );
  }

  const guard = await checkAgentGuard({ route: "GET /orders/{code}", request });
  if (!guard.allow) {
    throw new PublicApiError(
      429,
      "rate_limited",
      "Too many lookups. Please slow down.",
      guard.retryAfterSeconds || 60,
    );
  }

  let result;
  try {
    result = await lookupOrder(normalized);
  } catch (err) {
    if (err instanceof OrderLookupConfigError) {
      throw new PublicApiError(
        503,
        "order_lookup_unavailable",
        "Order tracking is temporarily unavailable.",
      );
    }
    if (err instanceof OrderLookupApiError) {
      throw new PublicApiError(
        502,
        "order_lookup_failed",
        "Could not look up this order right now. Please try again shortly.",
      );
    }
    throw err;
  }

  if (!result.found) {
    throw new PublicApiError(404, "order_not_found", `No order found for code ${normalized}.`);
  }

  // Explicit mapping — never spread the upstream object, so a future field
  // added to the WordPress lookup can't silently leak customer data.
  return {
    found: true as const,
    orderNumber: result.orderNumber,
    status: result.status,
    dateCreated: result.dateCreated,
    isPaid: result.isPaid,
    paymentMethodTitle: result.paymentMethodTitle,
    codAmount: result.codAmount,
    trackingCode: result.trackingCode,
    trackingUrl: result.trackingUrl,
    expectedDelivery: result.expectedDelivery,
  };
}

export function getQuoteOptions(lang: Locale) {
  const dict = getTranslations(lang);
  return {
    endpoint: "/api/public/v1/quote-requests",
    requiredFields: ["businessName", "contact", "phone", "topic"],
    optionalFields: ["details", "lang"],
    minimumKg: 5,
    pricing: "quote_only" as const,
    topics: WHOLESALE_TOPIC_OPTIONS.map((o) => ({
      value: o.value,
      label: t(dict, o.labelKey, o.fallback),
      labelVi: WHOLESALE_TOPIC_LABELS_VI[o.value],
    })),
  };
}
