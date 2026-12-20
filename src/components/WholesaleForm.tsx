"use client";

import { useState, type FormEvent } from "react";
import { useI18n } from "@/i18n/use-locale";
import { WHOLESALE_TOPIC_OPTIONS, DEFAULT_WHOLESALE_TOPIC } from "@/lib/data";
import { Turnstile } from "@/components/Turnstile";
import { trackLead } from "@/lib/analytics";

const inputClasses =
  "bg-panel-alt border border-panel-border text-kraft placeholder:text-body-muted px-[18px] py-[15px] text-[15px] font-sans rounded-lg focus:outline-2 focus:outline-orange focus:-outline-offset-1";

export function WholesaleForm({ submitLabel }: { submitLabel?: string } = {}) {
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [captchaKey, setCaptchaKey] = useState(0);
  const { t } = useI18n();

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting) return;

    if (!turnstileToken) {
      setError(true);
      return;
    }

    const form = e.currentTarget;
    const data = new FormData(form);

    setError(false);
    setSubmitting(true);
    try {
      const res = await fetch("/api/wholesale", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessName: String(data.get("businessName") ?? ""),
          phone: String(data.get("phone") ?? ""),
          contact: String(data.get("contact") ?? ""),
          topic: String(data.get("topic") ?? ""),
          details: String(data.get("details") ?? ""),
          turnstileToken,
        }),
      });
      if (!res.ok) {
        throw new Error(`Wholesale inquiry submit failed (HTTP ${res.status})`);
      }
      setSubmitted(true);
      trackLead("wholesale");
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

  if (submitted) {
    return (
      <div className="rounded-lg border border-panel-border px-[18px] py-8 text-[15px] leading-[1.7]">
        {t("wholesale.contact.success")}
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-[14px]">
      <input
        name="businessName"
        placeholder={t("wholesale.contact.formBusiness")}
        required
        className={inputClasses}
      />
      <input
        name="phone"
        type="tel"
        placeholder={t("wholesale.contact.formPhone")}
        required
        className={inputClasses}
      />
      <input
        name="contact"
        placeholder={t("wholesale.contact.formContact")}
        required
        className={inputClasses}
      />
      <select
        name="topic"
        required
        defaultValue={DEFAULT_WHOLESALE_TOPIC}
        aria-label={t("wholesale.contact.formTopicWholesale", "Topic")}
        className={inputClasses}
      >
        {WHOLESALE_TOPIC_OPTIONS.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {t(opt.labelKey, opt.fallback)}
          </option>
        ))}
      </select>
      <textarea
        name="details"
        placeholder={t("wholesale.contact.formMessage")}
        rows={3}
        className={`${inputClasses} resize-none`}
      />
      <Turnstile key={captchaKey} action="wholesale" onVerify={setTurnstileToken} />
      {error && (
        <p role="alert" className="text-[13px] leading-[1.6] text-orange-dark">
          {t("wholesale.contact.error")}
        </p>
      )}
      <button
        type="submit"
        disabled={submitting || !turnstileToken}
        className="cursor-pointer rounded-full bg-orange py-4 text-center text-[14px] tracking-[0.06em] text-white uppercase transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {submitting ? t("wholesale.contact.submitting", "Sending…") : (submitLabel ?? t("wholesale.contact.submit"))}
      </button>
    </form>
  );
}
