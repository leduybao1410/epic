"use client";

import { useState, type FormEvent } from "react";
import { useI18n } from "@/i18n/use-locale";
import { Turnstile } from "@/components/Turnstile";
import { trackLead } from "@/lib/analytics";

const inputClasses =
  "w-full min-w-0 rounded-full border border-border-strong bg-kraft px-4 py-3 text-[14px] text-ink placeholder:text-body-muted focus:outline-2 focus:outline-orange focus:-outline-offset-1";

export function NewsletterSubscribe() {
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [captchaKey, setCaptchaKey] = useState(0);
  const { t, locale } = useI18n();

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting) return;

    if (!turnstileToken) {
      setError(true);
      return;
    }

    const form = e.currentTarget;
    const data = new FormData(form);
    const email = String(data.get("email") ?? "").trim();

    setError(false);
    setSubmitting(true);
    try {
      const res = await fetch("/api/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, locale, turnstileToken }),
      });
      if (!res.ok) {
        throw new Error(`Newsletter subscribe failed (HTTP ${res.status})`);
      }
      setSubmitted(true);
      trackLead("newsletter");
    } catch (err) {
      console.error(err);
      // Tokens are single-use — remount the widget so the visitor gets a
      // fresh challenge on their next attempt.
      setCaptchaKey((k) => k + 1);
      setError(true);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mt-5">
      {submitted ? (
        <p className="text-[13px] leading-[1.6] text-body">{t("footer.newsletter.success")}</p>
      ) : (
        <>
          <form onSubmit={handleSubmit} className="flex flex-wrap items-center gap-2">
            <label htmlFor="newsletter-email" className="sr-only">
              {t("footer.newsletter.placeholder")}
            </label>
            <input
              id="newsletter-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              placeholder={t("footer.newsletter.placeholder")}
              className={inputClasses}
            />
            <button
              type="submit"
              disabled={submitting || !turnstileToken}
              className="shrink-0 cursor-pointer rounded-full bg-orange px-5 py-3 text-[13px] tracking-[0.06em] text-white uppercase transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting
                ? t("footer.newsletter.submitting", "Signing up…")
                : t("footer.newsletter.button")}
            </button>
          </form>
          <Turnstile key={captchaKey} action="subscribe" onVerify={setTurnstileToken} />
          {error && (
            <p role="alert" className="mt-2 text-[13px] leading-[1.6] text-orange-dark">
              {t("footer.newsletter.error")}
            </p>
          )}
        </>
      )}
    </div>
  );
}
