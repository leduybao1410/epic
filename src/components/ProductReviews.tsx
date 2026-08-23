"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/use-locale";
import { Turnstile } from "@/components/Turnstile";
import { trackLead } from "@/lib/analytics";
import type { ProductReview, ReviewAggregate } from "@/lib/reviews";

const MAX_FIELD_LENGTH = 4000;
const MAX_NAME_LENGTH = 255;
const MAX_TITLE_LENGTH = 255;

/** "2026-08-23 14:30:00" (site-local, from the reviews plugin) → a readable date for the current locale. */
function formatDate(value: string, locale: string): string {
  const date = new Date(value.replace(" ", "T"));
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(locale === "vi" ? "vi-VN" : "en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

function Star({ filled }: { filled: boolean }) {
  return (
    <svg
      viewBox="0 0 20 20"
      className="h-[18px] w-[18px]"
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
  filledColor = "text-orange",
  emptyColor = "text-border-strong",
}: {
  rating: number;
  onSelect?: (r: number) => void;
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
            aria-label={`${n} star${n > 1 ? "s" : ""}`}
            aria-pressed={rating >= n}
            onClick={() => onSelect(n)}
            className={`cursor-pointer transition-colors hover:opacity-80 ${rating >= n ? filledColor : emptyColor}`}
          >
            <Star filled={rating >= n} />
          </button>
        ) : (
          <span key={n} className={`${rating >= n ? filledColor : emptyColor}`}>
            <Star filled={rating >= n} />
          </span>
        ),
      )}
    </span>
  );
}

function ReviewCard({ review, locale }: { review: ProductReview; locale: string }) {
  return (
    <li className="border-b border-border py-6 first:pt-0 last:border-b-0 last:pb-0">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <Stars rating={review.rating} />
        <span className="text-[13px] text-body-muted">
          {formatDate(review.createdAt, locale)}
        </span>
      </div>
      {review.title && (
        <h3 className="mt-2 font-display text-[17px] font-normal">{review.title}</h3>
      )}
      <div className="mt-1 font-mono text-[12px] tracking-[0.08em] text-body-muted uppercase">
        {review.author}
      </div>
      <p className="mt-2 text-[14px] leading-[1.7] whitespace-pre-line text-body">
        {review.content}
      </p>
    </li>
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

  return (
    <section
      aria-labelledby="reviews-title"
      className="border-t border-border px-14 py-16"
    >
      <h2 id="reviews-title" className="mb-8 font-display text-[30px] font-normal">
        {t("productDetail.reviews.title", "Customer reviews")}
      </h2>

      <div className="grid grid-cols-1 gap-12 lg:grid-cols-[1fr_380px]">
        {/* Published reviews */}
        <div>
          {aggregate && aggregate.reviewCount > 0 ? (
            <div className="mb-6 flex flex-wrap items-center gap-x-3 gap-y-1">
              <Stars rating={Math.round(aggregate.ratingValue)} />
              <span className="font-mono text-[14px] text-body">
                {aggregate.ratingValue.toFixed(1)}/5
              </span>
              <span className="text-[13px] text-body-muted">
                {t("productDetail.reviews.basedOn", "Based on")} {countText(aggregate.reviewCount)}
              </span>
            </div>
          ) : null}

          {reviews.length > 0 ? (
            <ul>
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
        <div className="self-start">
          {submitted ? (
            <p
              role="status"
              className="rounded-2xl bg-alt px-6 py-5 text-[14px] leading-[1.7] text-body"
            >
              {t(
                "productDetail.reviews.success",
                "Thank you — your review has been submitted and will appear once approved.",
              )}
            </p>
          ) : (
            <>
              <h3 className="mb-4 font-display text-[20px] font-normal">
                {t("productDetail.reviews.writeTitle", "Write a review")}
              </h3>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <div className="mb-2 font-mono text-[12px] tracking-[0.08em] text-body-muted uppercase">
                    {t("productDetail.reviews.ratingLabel", "Your rating")}
                  </div>
                  <Stars rating={rating} onSelect={setRating} />
                </div>

                <div>
                  <label htmlFor="review-author" className="mb-1.5 block text-[13px] text-body">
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
                  <label htmlFor="review-title" className="mb-1.5 block text-[13px] text-body">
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
                  <label htmlFor="review-content" className="mb-1.5 block text-[13px] text-body">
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
                  className="inline-flex w-full cursor-pointer items-center justify-center rounded-full bg-orange px-8 py-[14px] text-[13px] tracking-[0.08em] text-white uppercase transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:bg-alt disabled:text-body-muted"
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
