import "server-only";
import { fetchWithRetry } from "@/lib/httpRetry";

/**
 * Server-only client for the `epic-product-reviews` WordPress plugin's two
 * custom REST endpoints (wordpress-plugins/epic-product-reviews) — NOT the
 * WooCommerce REST API (reviews are the plugin's own entity).
 *
 * Reading (GET) is public by design — it only ever returns APPROVED,
 * moderated reviews, and it's what the product detail page's server
 * component uses to render the review section AND build the Product
 * JSON-LD, so the structured data always matches what's visible on the
 * page. Writing (POST) follows the same shared-secret `X-Epic-Secret`
 * header pattern as epic-wholesale-inquiries / epic-payment-store: set the
 * same value in EPIC_REVIEWS_SHARED_SECRET here and WooCommerce → Product
 * Reviews on the WordPress side.
 *
 * Reuses WC_URL (already required for the WooCommerce REST client) as the
 * WordPress site's base URL — both point at the same install.
 */

const WC_URL = process.env.WC_URL;
const EPIC_REVIEWS_SHARED_SECRET = process.env.EPIC_REVIEWS_SHARED_SECRET;

export class ReviewsConfigError extends Error {}
export class ReviewsApiError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

/** One published (approved) customer review, exactly as the plugin serves it. */
export type ProductReview = {
  id: number;
  author: string;
  /** 1–5 */
  rating: number;
  title: string;
  content: string;
  /** MySQL "YYYY-MM-DD HH:MM:SS", WordPress site time. */
  createdAt: string;
};

/** Aggregate over the product's APPROVED reviews only — what goes into the Product JSON-LD's aggregateRating. */
export type ReviewAggregate = {
  ratingValue: number;
  reviewCount: number;
};

export type ProductReviewsData = {
  reviews: ProductReview[];
  aggregate: ReviewAggregate | null;
};

const EMPTY: ProductReviewsData = { reviews: [], aggregate: null };

function requireWriteConfig() {
  if (!WC_URL || !EPIC_REVIEWS_SHARED_SECRET) {
    throw new ReviewsConfigError(
      "WC_URL and EPIC_REVIEWS_SHARED_SECRET must be set (see .env.example).",
    );
  }
  return { url: WC_URL.replace(/\/$/, ""), secret: EPIC_REVIEWS_SHARED_SECRET };
}

/**
 * Approved reviews + aggregate for one product. Never throws: a missing
 * config or an unreachable/unconfigured WordPress install degrades to
 * `{ reviews: [], aggregate: null }` so the product detail page still
 * renders (it just omits the review section's content and the
 * aggregateRating/review structured-data fields — the same as a product
 * with no reviews yet). The page calls this on every render (the catalog is
 * already `cache: "no-store"`), so a newly approved review shows up with no
 * extra caching wrinkle.
 */
export async function getProductReviews(productId: number): Promise<ProductReviewsData> {
  if (!WC_URL || !productId) return EMPTY;

  let res: Response;
  try {
    res = await fetchWithRetry(
      `${WC_URL.replace(/\/$/, "")}/wp-json/epic-reviews/v1/reviews?product=${productId}`,
      { cache: "no-store" },
    );
  } catch (err) {
    console.warn("Product reviews fetch failed (reviews will not render)", err);
    return EMPTY;
  }

  if (!res.ok) {
    console.warn(`Product reviews endpoint returned HTTP ${res.status}`);
    return EMPTY;
  }

  const body = (await res.json().catch(() => null)) as {
    reviews?: unknown;
    aggregate?: unknown;
  } | null;
  if (!body) return EMPTY;

  const reviews = Array.isArray(body.reviews)
    ? body.reviews.filter(isProductReview).map((r) => r)
    : [];
  const aggregate = isReviewAggregate(body.aggregate) ? body.aggregate : null;

  return { reviews, aggregate };
}

export type SubmitReviewInput = {
  /** WooCommerce product id the review is for. */
  productId: number;
  author: string;
  /** 1–5 */
  rating: number;
  title: string;
  content: string;
  /** BCP-47 locale the review was written in (e.g. "en", "vi") — informational only, shown in the moderation screen. */
  locale: string;
};

/**
 * Submits a customer review to WordPress, where it's stored `pending` until
 * a staff member approves it under WooCommerce → Product Reviews — only then
 * does it appear on the site or in structured data. Throws
 * `ReviewsConfigError` if env vars are missing, `ReviewsApiError` for any
 * non-2xx response or network failure the caller should surface as a failed
 * submission.
 */
export async function submitProductReview(input: SubmitReviewInput): Promise<void> {
  const { url, secret } = requireWriteConfig();

  let res: Response;
  try {
    res = await fetchWithRetry(`${url}/wp-json/epic-reviews/v1/reviews`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Epic-Secret": secret,
      },
      body: JSON.stringify(input),
      cache: "no-store",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown network error";
    throw new ReviewsApiError(`Could not reach the product reviews endpoint: ${message}`, undefined, err);
  }

  if (!res.ok) {
    const json = await res.json().catch(() => null);
    throw new ReviewsApiError(
      (json && typeof json === "object" && "message" in json
        ? String((json as { message: unknown }).message)
        : undefined) ?? `Product review submission failed (HTTP ${res.status})`,
      res.status,
      json,
    );
  }
}

function isProductReview(value: unknown): value is ProductReview {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === "number" &&
    typeof v.author === "string" &&
    typeof v.rating === "number" &&
    typeof v.title === "string" &&
    typeof v.content === "string" &&
    typeof v.createdAt === "string"
  );
}

function isReviewAggregate(value: unknown): value is ReviewAggregate {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return typeof v.ratingValue === "number" && typeof v.reviewCount === "number";
}
