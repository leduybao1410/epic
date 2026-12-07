"use client";

import { useState } from "react";
import { useI18n } from "@/i18n/use-locale";
import { Turnstile } from "@/components/Turnstile";
import type { EventItem, EventQuestion } from "@/lib/events-shared";

type AnswerState = { text: string; options: string[] };

type Result =
  | { status: "confirmed" | "waitlisted"; code: string; waitlist_position: number }
  | { status: "already_registered"; code: string };

const TURNSTILE_CONFIGURED = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY);

/**
 * Event registration form.
 *
 * The identity fields are always name + "email or phone": a visitor may leave
 * either blank, but not both. Phone numbers are stored for the team to call
 * and are deliberately **not** verified — no OTP, no SMS, no confirmation
 * message unless an email address was supplied.
 *
 * Questions are rendered from the administrator's configuration; nothing here
 * hardcodes a survey.
 */
export function EventRegistrationForm({ event }: { event: EventItem }) {
  const { t, locale } = useI18n();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [answers, setAnswers] = useState<Record<number, AnswerState>>({});
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileKey, setTurnstileKey] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);

  if (!event.registration_open) {
    return (
      <div className="rounded-2xl border border-border bg-alt/60 p-6 text-[14px] text-body-muted">
        {t("events.registration.closed")}
      </div>
    );
  }

  const questions = event.questions ?? [];

  function answerFor(questionId: number): AnswerState {
    return answers[questionId] ?? { text: "", options: [] };
  }

  function setText(questionId: number, text: string) {
    setAnswers((current) => ({ ...current, [questionId]: { ...answerFor(questionId), text } }));
  }

  function toggleOption(question: EventQuestion, value: string, checked: boolean) {
    setAnswers((current) => {
      const previous = current[question.id] ?? { text: "", options: [] };
      let options: string[];
      if (question.type === "single_choice") {
        options = checked ? [value] : [];
      } else {
        options = checked
          ? [...previous.options.filter((entry) => entry !== value), value]
          : previous.options.filter((entry) => entry !== value);
        if (question.max_choices > 0 && options.length > question.max_choices) return current;
      }
      return { ...current, [question.id]: { text: "", options } };
    });
  }

  function validate(): string {
    if (!name.trim()) return t("events.registration.name");
    if (!email.trim() && !phone.trim()) return t("events.registration.contactHint");
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return t("events.registration.errorGeneric");
    }
    const normalisedPhone = phone.trim().replace(/[\s.\-()]/g, "");
    if (normalisedPhone && !/^0\d{9}$/.test(normalisedPhone) && !/^\+?84\d{9}$/.test(normalisedPhone)) {
      return t("events.registration.contactHint");
    }
    for (const question of questions) {
      const answer = answerFor(question.id);
      const empty = question.type === "short_text" || question.type === "long_text" ? !answer.text.trim() : answer.options.length === 0;
      if (question.required && empty) return question.label;
      if (question.type === "multi_choice") {
        if (question.min_choices > 0 && answer.options.length < question.min_choices) return question.label;
        if (question.max_choices > 0 && answer.options.length > question.max_choices) return question.label;
      }
    }
    return "";
  }

  async function submit(formEvent: React.FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    setError("");
    const problem = validate();
    if (problem) {
      setError(problem);
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        event: event.slug,
        name: name.trim(),
        email: email.trim() || undefined,
        phone: phone.trim() || undefined,
        note: note.trim() || undefined,
        lang: locale,
        turnstileToken,
        answers: questions
          .map((question) => {
            const answer = answerFor(question.id);
            if (question.type === "short_text" || question.type === "long_text") {
              return answer.text.trim() ? { question_id: question.id, text: answer.text.trim() } : null;
            }
            return answer.options.length ? { question_id: question.id, options: answer.options } : null;
          })
          .filter(Boolean),
      };
      const response = await fetch("/api/public/v1/events/registrations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await response.json().catch(() => null) as
        | { data?: { status?: string; code?: string; waitlist_position?: number }; error?: string; code?: string }
        | null;
      if (!response.ok) {
        setError(data?.error || t("events.registration.errorGeneric"));
        setTurnstileKey((key) => key + 1);
        return;
      }
      const registration = data?.data;
      if (!registration?.code) {
        setError(t("events.registration.errorGeneric"));
        return;
      }
      if (registration.status === "already_registered") {
        setResult({ status: "already_registered", code: registration.code });
      } else {
        setResult({
          status: registration.status === "waitlisted" ? "waitlisted" : "confirmed",
          code: registration.code,
          waitlist_position: registration.waitlist_position ?? 0,
        });
      }
    } catch {
      setError(t("events.registration.errorGeneric"));
    } finally {
      setSubmitting(false);
    }
  }

  if (result) {
    const waitlisted = result.status === "waitlisted";
    return (
      <div className="rounded-2xl border border-orange/40 bg-orange/5 p-6">
        <h2 className="font-display text-[26px] leading-tight">
          {result.status === "already_registered"
            ? t("events.registration.alreadyRegistered")
            : waitlisted
              ? t("events.registration.successWaitlisted")
              : t("events.registration.successTitle")}
        </h2>
        <p className="mt-2 text-[14px] leading-relaxed text-body-muted">
          {result.status === "already_registered"
            ? ""
            : waitlisted
              ? t("events.registration.successWaitlistBody")
              : t("events.registration.successConfirmed")}
        </p>
        <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-2 font-mono text-[12px] tracking-[0.08em]">
          <div>
            <dt className="text-muted">{t("events.registration.code")}</dt>
            <dd className="mt-0.5 text-[16px] tracking-[0.12em] text-ink">{result.code}</dd>
          </div>
          {waitlisted && result.status === "waitlisted" && (
            <div>
              <dt className="text-muted">{t("events.registration.waitlistPosition")}</dt>
              <dd className="mt-0.5 text-[16px] text-ink">#{result.waitlist_position}</dd>
            </div>
          )}
        </dl>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="rounded-2xl border border-border bg-alt/40 p-5 md:p-6" noValidate>
      <h2 className="font-display text-[26px] leading-tight">{t("events.registration.heading")}</h2>
      <p className="mt-1 mb-5 text-[13px] leading-relaxed text-body-muted">{t("events.registration.contactHint")}</p>

      {error && (
        <div role="alert" className="mb-4 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-[13px] text-red-800">
          {error}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <label className="block md:col-span-2">
          <span className="mb-1.5 block font-mono text-[11px] tracking-[0.1em] text-muted uppercase">
            {t("events.registration.name")} *
          </span>
          <input
            className="w-full rounded-lg border border-border-strong bg-kraft px-3 py-2.5 text-[14px] text-ink outline-none focus:border-orange"
            value={name}
            onChange={(input) => setName(input.target.value)}
            placeholder={t("events.registration.namePlaceholder")}
            maxLength={200}
            autoComplete="name"
            required
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block font-mono text-[11px] tracking-[0.1em] text-muted uppercase">
            {t("events.registration.email")}
          </span>
          <input
            className="w-full rounded-lg border border-border-strong bg-kraft px-3 py-2.5 text-[14px] text-ink outline-none focus:border-orange"
            value={email}
            onChange={(input) => setEmail(input.target.value)}
            type="email"
            inputMode="email"
            autoComplete="email"
            maxLength={191}
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block font-mono text-[11px] tracking-[0.1em] text-muted uppercase">
            {t("events.registration.phone")}
          </span>
          <input
            className="w-full rounded-lg border border-border-strong bg-kraft px-3 py-2.5 text-[14px] text-ink outline-none focus:border-orange"
            value={phone}
            onChange={(input) => setPhone(input.target.value)}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            maxLength={20}
          />
        </label>
      </div>

      {questions.map((question) => {
        const answer = answerFor(question.id);
        const inputId = `event-question-${question.id}`;
        const helpId = question.help_text ? `${inputId}-help` : undefined;
        const choiceHint = question.type === "single_choice"
          ? t("events.registration.chooseOne")
          : t("events.registration.chooseMany");
        return (
          <fieldset key={question.id} className="mt-5 border-0 p-0">
            <legend className="mb-1.5 font-mono text-[11px] tracking-[0.1em] text-muted uppercase">
              {question.label} {question.required && <span aria-hidden="true">*</span>}
            </legend>
            {(() => {
              if (question.type === "short_text") {
                return (
                  <input
                    id={inputId}
                    aria-describedby={helpId}
                    className="w-full rounded-lg border border-border-strong bg-kraft px-3 py-2.5 text-[14px] text-ink outline-none focus:border-orange"
                    value={answer.text}
                    onChange={(input) => setText(question.id, input.target.value)}
                    maxLength={2000}
                    required={question.required}
                  />
                );
              }
              if (question.type === "long_text") {
                return (
                  <textarea
                    id={inputId}
                    aria-describedby={helpId}
                    className="min-h-[96px] w-full rounded-lg border border-border-strong bg-kraft px-3 py-2.5 text-[14px] text-ink outline-none focus:border-orange"
                    value={answer.text}
                    onChange={(input) => setText(question.id, input.target.value)}
                    maxLength={2000}
                    required={question.required}
                  />
                );
              }
              return (
                <div className="flex flex-col gap-2">
                  <p className="text-[12px] text-muted">
                    {choiceHint}
                    {question.max_choices > 0
                      ? ` · ${t("events.registration.maxChoices", "up to {}").replace("{}", String(question.max_choices))}`
                      : ""}
                  </p>
                  {question.options.map((option) => {
                    const checked = answer.options.includes(option.value);
                    return (
                      <label key={`${question.id}-${option.value}`} className="flex items-start gap-2.5 text-[14px] leading-snug text-ink">
                        <input
                          type={question.type === "single_choice" ? "radio" : "checkbox"}
                          name={`question-${question.id}`}
                          value={option.value}
                          checked={checked}
                          onChange={(input) => toggleOption(question, option.value, input.target.checked)}
                          className="mt-0.5 h-4 w-4 accent-orange"
                        />
                        <span>{option.label}</span>
                      </label>
                    );
                  })}
                </div>
              );
            })()}
            {question.help_text && <p id={helpId} className="mt-1.5 text-[12px] text-muted">{question.help_text}</p>}
          </fieldset>
        );
      })}

      <label className="mt-5 block">
        <span className="mb-1.5 block font-mono text-[11px] tracking-[0.1em] text-muted uppercase">
          {t("events.registration.note")}
        </span>
        <textarea
          className="min-h-[72px] w-full rounded-lg border border-border-strong bg-kraft px-3 py-2.5 text-[14px] text-ink outline-none focus:border-orange"
          value={note}
          onChange={(input) => setNote(input.target.value)}
          placeholder={t("events.registration.notePlaceholder")}
          maxLength={1000}
        />
      </label>

      <p className="mt-4 text-[12px] leading-relaxed text-muted">{t("events.registration.emailNotice")}</p>

      {TURNSTILE_CONFIGURED && (
        <div className="mt-4">
          <Turnstile key={turnstileKey} action="event-register" onVerify={setTurnstileToken} />
        </div>
      )}

      <button
        type="submit"
        disabled={submitting || (TURNSTILE_CONFIGURED && !turnstileToken)}
        className="mt-5 inline-flex min-h-[46px] items-center justify-center rounded-full bg-ink px-7 text-[13px] font-medium tracking-[0.08em] text-kraft uppercase transition-opacity hover:opacity-90 disabled:opacity-50"
      >
        {submitting ? t("events.registration.submitting") : t("events.registration.submit")}
      </button>
    </form>
  );
}
