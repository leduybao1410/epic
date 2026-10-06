"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/use-locale";
import { getLocaleMeta } from "@/i18n/paths";
import type { Locale } from "@/i18n/types";
import { Turnstile } from "@/components/Turnstile";
import { trackLead } from "@/lib/analytics";
import type { ProductReview, ReviewAggregate } from "@/lib/reviews";

const MAX_FIELD_LENGTH = 4000;
const MAX_NAME_LENGTH = 255;
const MAX_TITLE_LENGTH = 255;

/** "2026-08-23 14:30:00" (site-local, from the reviews plugin) → a readable date for the current locale. */
function formatDate(value: string, locale: Locale): string {
  const date = new Date(value.replace(" ", "T"));
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(getLocaleMeta(locale).intlTag, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

/** First letters of the reviewer's name, for the avatar chip. */
function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0].charAt(0).toUpperCase();
  const last = parts.length > 1 ? parts[parts.length - 1].charAt(0).toUpperCase() : "";
  return first + last;
}

function Star({ filled, size = 18 }: { filled: boolean; size?: number }) {
  return (
    <svg
      viewBox="0 0 20 20"
      className="h-[18px] w-[18px]"
      style={{ width: size, height: size }}
      aria-hidden="true"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinejoin="round"
    >
      <path d="M10 1.6l2.6 5.3 5.9.9-4.3 4.1 1 5.8L10 15.1l-5.2 2.6 1-5.8L1.5 7.8l5.9-.9L10 1.6z" />
    </svg>
  );
}

/** 5 stars for `rating` (1–5) — decorative by default, or clickable buttons when `onSelect` is given. */
function Stars({
  rating,
  onSelect,
  starLabel,
  size = 18,
  filledColor = "text-orange",
  emptyColor = "text-border-strong",
}: {
  rating: number;
  onSelect?: (r: number) => void;
  starLabel?: (rating: number) => string;
  size?: number;
  filledColor?: string;
  emptyColor?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-0.5 ${onSelect ? "" : "select-none"}`}
      aria-label={`${rating} / 5`}
    >
      {[1, 2, 3, 4, 5].map((n) =>
        onSelect ? (
          <button
            key={n}
            type="button"
            aria-label={starLabel?.(n) ?? `${n} star${n > 1 ? "s" : ""}`}
            aria-pressed={rating >= n}
            onClick={() => onSelect(n)}
            className={`flex min-h-11 min-w-11 cursor-pointer items-center justify-center transition-colors hover:opacity-80 ${rating >= n ? filledColor : emptyColor}`}
          >
            <Star filled={rating >= n} size={size} />
          </button>
        ) : (
          <span key={n} className={`${rating >= n ? filledColor : emptyColor}`}>
            <Star filled={rating >= n} size={size} />
          </span>
        ),
      )}
    </span>
  );
}

function ReviewCard({ review, locale }: { review: ProductReview; locale: Locale }) {
  return (
    <li className="rounded-2xl bg-alt px-6 py-6">
      <div className="flex items-start gap-4">
        <span
          aria-hidden="true"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-orange-light font-mono text-[13px] tracking-[0.02em] text-orange-dark"
        >
          {initials(review.author)}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Stars rating={review.rating} />
            <span className="font-mono text-[11px] tracking-[0.06em] text-body-muted uppercase">
              {formatDate(review.createdAt, locale)}
            </span>
          </div>

          <div className="mt-2 font-mono text-[12px] tracking-[0.08em] text-body-muted uppercase">
            {review.author}
          </div>

          {review.title && (
            <h3 className="mt-2 font-display text-[17px] font-normal text-ink">
              {review.title}
            </h3>
          )}

          <p className="mt-1.5 text-[14px] leading-[1.7] whitespace-pre-line text-body">
            {review.content}
          </p>
        </div>
      </div>
    </li>
  );
}

/** Big average + star summary + per-rating distribution bars. */
function RatingSummary({
  reviews,
  aggregate,
  countText,
  basedOn,
}: {
  reviews: ProductReview[];
  aggregate: ReviewAggregate | null;
  countText: string;
  basedOn: string;
}) {
  const total = aggregate?.reviewCount ?? reviews.length;
  const average = aggregate?.ratingValue ?? (total > 0 ? reviews.reduce((s, r) => s + r.rating, 0) / total : 0);

  const distribution = useMemo(() => {
    const counts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    for (const r of reviews) {
      const rating = Math.min(5, Math.max(1, Math.round(r.rating)));
      counts[rating] += 1;
    }
    return counts;
  }, [reviews]);

  if (total === 0) return null;

  return (
    <div className="grid grid-cols-1 gap-8 rounded-2xl border border-border-strong bg-alt p-7 sm:grid-cols-[auto_1fr] sm:items-center">
      <div className="flex flex-col items-start gap-2">
        <div className="flex items-end gap-3">
          <span className="font-display text-[56px] leading-none font-semibold text-ink">
            {average.toFixed(1)}
          </span>
          <span className="font-mono text-[15px] text-muted">/5</span>
        </div>
        <Stars rating={Math.round(average)} size={22} />
        <span className="text-[13px] text-body-muted">
          {basedOn} {countText}
        </span>
      </div>

      <div className="space-y-2">
        {[5, 4, 3, 2, 1].map((star) => {
          const count = distribution[star] ?? 0;
          const pct = total > 0 ? (count / total) * 100 : 0;
          return (
            <div key={star} className="flex items-center gap-3">
              <span className="w-10 shrink-0 font-mono text-[12px] text-body-muted tabular-nums">
                {star}★
              </span>
              <div className="h-[6px] flex-1 overflow-hidden rounded-full bg-border">
                <div
                  className="h-full rounded-full bg-orange transition-[width] duration-500"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <span className="w-6 shrink-0 text-right font-mono text-[12px] text-muted tabular-nums">
                {count}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function ProductReviews({
  productId,
  reviews,
  aggregate,
}: {
  productId: number;
  reviews: ProductReview[];
  aggregate: ReviewAggregate | null;
}) {
  const router = useRouter();
  const { t, locale } = useI18n();

  const [rating, setRating] = useState(0);
  const [author, setAuthor] = useState("");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [captchaKey, setCaptchaKey] = useState(0);
  const [showReviewForm, setShowReviewForm] = useState(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting) return;

    if (rating < 1) {
      setError(t("productDetail.reviews.errorRating", "Please choose a rating."));
      return;
    }
    if (!turnstileToken) {
      setError(t("productDetail.reviews.error", "Something went wrong. Please try again."));
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId,
          author,
          rating,
          title,
          content,
          locale,
          turnstileToken,
        }),
      });
      if (!res.ok) {
        const json = await res.json().catch(() => null);
        throw new Error(
          json && typeof json === "object" && "error" in json
            ? String((json as { error: unknown }).error)
            : `Review submission failed (HTTP ${res.status})`,
        );
      }
      setSubmitted(true);
      trackLead("review", { product_id: productId });
      // The new review is stored `pending` — this refresh re-fetches the
      // server-side review list so a just-approved review (or an unchanged
      // empty state) reflects reality without a full page load.
      router.refresh();
    } catch (err) {
      console.error(err);
      // Tokens are single-use — remount the widget so the visitor gets a
      // fresh challenge on their next attempt.
      setCaptchaKey((k) => k + 1);
      setTurnstileToken("");
      setError(
        t("productDetail.reviews.error", "Something went wrong. Please try again."),
      );
    } finally {
      setSubmitting(false);
    }
  }

  const countText = (count: number): string => {
    const template =
      count === 1
        ? t("productDetail.reviews.countOne", "{} review")
        : t("productDetail.reviews.countOther", "{} reviews");
    return template.replace("{}", String(count));
  };

  const inputClasses =
    "w-full min-w-0 rounded-xl border border-border-strong bg-kraft px-4 py-3 text-[14px] text-ink placeholder:text-body-muted focus:outline-2 focus:outline-orange focus:-outline-offset-1";

  const labelClasses =
    "mb-1.5 block text-[13px] font-medium text-ink";
  const starLabel = (stars: number) =>
    t("productDetail.reviews.starRatingLabel", "{} stars").replace("{}", String(stars));
  const totalReviews = aggregate?.reviewCount ?? reviews.length;

  return (
    <section
      aria-labelledby="reviews-title"
      className="border-t border-border px-5 py-16 sm:px-14"
    >
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="font-mono text-[12px] tracking-[0.16em] text-orange-dark uppercase">
          {t("productDetail.reviews.eyebrow", "Reviews")}
        </div>
        <h2
          id="reviews-title"
          className="mt-2 font-display text-[30px] font-normal text-ink"
        >
          {t("productDetail.reviews.title", "Customer reviews")}
        </h2>
        <div className="flex flex-wrap items-center gap-4">
          {totalReviews > 0 && (
            <div className="flex items-center gap-2 text-[13px] text-body-muted">
              <Stars rating={Math.round(aggregate?.ratingValue ?? 0)} />
              <span>{countText(totalReviews)}</span>
            </div>
          )}
          {!submitted && (
            <button
              type="button"
              onClick={() => setShowReviewForm((visible) => !visible)}
              aria-expanded={showReviewForm}
              aria-controls="product-review-form"
              className="inline-flex min-h-11 items-center justify-center rounded-full border border-ink px-5 text-[12px] tracking-[0.04em] text-ink transition-colors hover:bg-ink hover:text-kraft focus-visible:outline-2 focus-visible:outline-orange"
            >{t("productDetail.reviews.writeTitle", "Write a review")}</button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-12 lg:grid-cols-[1fr_380px]">
        {/* Published reviews */}
        <div className="space-y-6">
          <RatingSummary
            reviews={reviews}
            aggregate={aggregate}
            countText={countText(aggregate?.reviewCount ?? reviews.length)}
            basedOn={t("productDetail.reviews.basedOn", "Based on")}
          />

          {reviews.length > 0 ? (
            <ul className="space-y-4">
              {reviews.map((review) => (
                <ReviewCard key={review.id} review={review} locale={locale} />
              ))}
            </ul>
          ) : (
            <p className="text-[14px] leading-[1.7] text-body-muted">
              {t(
                "productDetail.reviews.empty",
                "No reviews yet — be the first to share your thoughts on this coffee.",
              )}
            </p>
          )}
        </div>

        {/* Write a review */}
        <div id="product-review-form" className={`${showReviewForm || submitted ? "block" : "hidden"} self-start rounded-2xl border border-border-strong bg-alt p-6`}>
          {submitted ? (
            <p
              role="status"
              className="text-[14px] leading-[1.7] text-body"
            >
              {t(
                "productDetail.reviews.success",
                "Thank you — your review has been submitted and will appear once approved.",
              )}
            </p>
          ) : (
            <>
              <h3 className="mb-1 font-display text-[20px] font-normal text-ink">
                {t("productDetail.reviews.writeTitle", "Write a review")}
              </h3>
              <div className="mb-5 font-mono text-[11px] tracking-[0.1em] text-body-muted uppercase">
                {t("productDetail.reviews.writeLabel", "Share your experience")}
              </div>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <div className="mb-2 font-mono text-[12px] tracking-[0.08em] text-body-muted uppercase">
                    {t("productDetail.reviews.ratingLabel", "Your rating")}
                  </div>
                  <Stars rating={rating} onSelect={setRating} starLabel={starLabel} size={24} />
                </div>

                <div>
                  <label htmlFor="review-author" className={labelClasses}>
                    {t("productDetail.reviews.nameLabel", "Your name")}
                  </label>
                  <input
                    id="review-author"
                    name="author"
                    type="text"
                    autoComplete="name"
                    required
                    maxLength={MAX_NAME_LENGTH}
                    value={author}
                    onChange={(e) => setAuthor(e.target.value)}
                    placeholder={t("productDetail.reviews.namePlaceholder", "e.g. Minh")}
                    className={inputClasses}
                  />
                </div>

                <div>
                  <label htmlFor="review-title" className={labelClasses}>
                    {t("productDetail.reviews.titleLabel", "Review title (optional)")}
                  </label>
                  <input
                    id="review-title"
                    name="title"
                    type="text"
                    maxLength={MAX_TITLE_LENGTH}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={t("productDetail.reviews.titlePlaceholder", "e.g. Rich and smooth")}
                    className={inputClasses}
                  />
                </div>

                <div>
                  <label htmlFor="review-content" className={labelClasses}>
                    {t("productDetail.reviews.contentLabel", "Your review")}
                  </label>
                  <textarea
                    id="review-content"
                    name="content"
                    rows={4}
                    required
                    maxLength={MAX_FIELD_LENGTH}
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    placeholder={t(
                      "productDetail.reviews.contentPlaceholder",
                      "What did you like about this coffee?",
                    )}
                    className={`${inputClasses} resize-y rounded-2xl`}
                  />
                </div>

                <Turnstile key={captchaKey} action="review" onVerify={setTurnstileToken} />

                <button
                  type="submit"
                  disabled={submitting || !turnstileToken}
                  className="inline-flex w-full cursor-pointer items-center justify-center rounded-full bg-orange px-8 py-[14px] text-[13px] tracking-[0.08em] text-white uppercase transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:bg-border disabled:text-body-muted"
                >
                  {submitting
                    ? t("productDetail.reviews.submitting", "Submitting…")
                    : t("productDetail.reviews.submit", "Submit review")}
                </button>

                {error && (
                  <p role="alert" className="text-[13px] leading-[1.6] text-orange-dark">
                    {error}
                  </p>
                )}
              </form>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
