"use client";

import { useState, type FormEvent } from "react";
import { useI18n } from "@/i18n/use-locale";
import { SAMPLE_TASTE_OPTIONS, SAMPLE_BREW_OPTIONS } from "@/lib/data";
import { Turnstile } from "@/components/Turnstile";
import {
  NewProvinceSelect,
  NewWardSelect,
  addressSelectClassName,
} from "@/components/VietnamNewAddressSelect";
import { trackLead } from "@/lib/analytics";

const inputClasses =
  "w-full rounded-lg border border-border-strong bg-kraft text-ink placeholder:text-body-muted px-[14px] py-[12px] text-[15px] font-sans focus:outline-2 focus:outline-orange focus:-outline-offset-1";

/** Vietnam mobile number: exactly 10 digits, starting with 0. */
const PHONE_RE = /^0\d{9}$/;

/** Strips the spaces/dots/dashes people type between digit groups, e.g. "0901 234 567" → "0901234567". */
function normalizePhone(value: string): string {
  return value.replace(/[\s.-]/g, "");
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[12px] text-body-muted">{label}</span>
      {children}
    </label>
  );
}

export function SampleForm() {
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(false);
  const [phoneError, setPhoneError] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [captchaKey, setCaptchaKey] = useState(0);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [provinceCode, setProvinceCode] = useState("");
  const [provinceName, setProvinceName] = useState("");
  const [wardCode, setWardCode] = useState("");
  const [wardName, setWardName] = useState("");
  const [street, setStreet] = useState("");
  const [taste, setTaste] = useState("");
  const [brew, setBrew] = useState("");
  const { t } = useI18n();

  // Suffix for the optional fields, e.g. "Email (optional)".
  const optional = t("roastery.sample.optional", "(optional)");

  function handleProvinceChange(code: string, province: string) {
    setProvinceCode(code);
    setProvinceName(province);
    setWardCode("");
    setWardName("");
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting) return;

    if (!turnstileToken) {
      setError(true);
      return;
    }

    // Vietnam mobile number: 10 digits, starting with 0. Validate a
    // separator-stripped copy so "0901 234 567" is accepted, then submit the
    // normalized digits-only value.
    const normalizedPhone = normalizePhone(phone);
    if (!PHONE_RE.test(normalizedPhone)) {
      setPhoneError(true);
      return;
    }

    setError(false);
    setPhoneError(false);
    setSubmitting(true);
    try {
      const res = await fetch("/api/sample", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          phone: normalizedPhone,
          province: provinceName,
          ward: wardName,
          street,
          taste,
          brew,
          turnstileToken,
        }),
      });
      if (!res.ok) {
        throw new Error(`Sample request submit failed (HTTP ${res.status})`);
      }
      setSubmitted(true);
      trackLead("sample");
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
      <div className="rounded-lg border border-border-strong px-[18px] py-8 text-[15px] leading-[1.7] text-ink">
        {t("roastery.sample.success")}
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-[14px]">
      <Field label={t("roastery.sample.formName")}>
        <input
          name="name"
          autoComplete="name"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t("roastery.sample.formNamePlaceholder", "Nguyễn Văn A")}
          className={inputClasses}
        />
      </Field>

      <Field label={`${t("roastery.sample.formEmail")} ${optional}`}>
        <input
          name="email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder={t("roastery.sample.formEmailPlaceholder", "you@email.com")}
          className={inputClasses}
        />
      </Field>

      <Field label={t("roastery.sample.formPhone")}>
        <input
          name="phone"
          type="tel"
          inputMode="numeric"
          autoComplete="tel"
          required
          value={phone}
          onChange={(e) => {
            setPhone(e.target.value);
            if (phoneError) setPhoneError(false);
          }}
          aria-invalid={phoneError}
          placeholder={t("roastery.sample.formPhonePlaceholder", "0901234567")}
          className={inputClasses}
        />
        {phoneError && (
          <span role="alert" className="mt-1 block text-[12px] leading-[1.5] text-orange-dark">
            {t("roastery.sample.errorPhone")}
          </span>
        )}
      </Field>

      <Field label={t("roastery.sample.formProvince")}>
        <NewProvinceSelect
          value={provinceCode}
          onChange={handleProvinceChange}
          placeholder={t("roastery.sample.selectProvince")}
        />
      </Field>

      <Field label={t("roastery.sample.formWard")}>
        {provinceCode === "" ? (
          <select disabled value="" className={addressSelectClassName}>
            <option value="">{t("roastery.sample.selectWardFirst")}</option>
          </select>
        ) : (
          <NewWardSelect
            key={provinceCode}
            provinceId={provinceCode}
            value={wardCode}
            onChange={(code, name) => {
              setWardCode(code);
              setWardName(name);
            }}
            placeholder={t("roastery.sample.searchWard")}
          />
        )}
      </Field>

      <Field label={t("roastery.sample.formStreet")}>
        <input
          name="street"
          autoComplete="street-address"
          required
          value={street}
          onChange={(e) => setStreet(e.target.value)}
          placeholder={t("roastery.sample.formStreetPlaceholder")}
          className={inputClasses}
        />
      </Field>

      <Field label={`${t("roastery.sample.formTaste")} ${optional}`}>
        <select
          name="taste"
          value={taste}
          onChange={(e) => setTaste(e.target.value)}
          className={inputClasses}
        >
          <option value="">{t("roastery.sample.selectTaste")}</option>
          {SAMPLE_TASTE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {t(opt.labelKey, opt.fallback)}
            </option>
          ))}
        </select>
      </Field>

      <Field label={`${t("roastery.sample.formBrew")} ${optional}`}>
        <select
          name="brew"
          value={brew}
          onChange={(e) => setBrew(e.target.value)}
          className={inputClasses}
        >
          <option value="">{t("roastery.sample.selectBrew")}</option>
          {SAMPLE_BREW_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {t(opt.labelKey, opt.fallback)}
            </option>
          ))}
        </select>
      </Field>

      <Turnstile key={captchaKey} action="sample" onVerify={setTurnstileToken} />
      {error && (
        <p role="alert" className="text-[13px] leading-[1.6] text-orange-dark">
          {t("roastery.sample.error")}
        </p>
      )}
      <button
        type="submit"
        disabled={submitting || !turnstileToken || !wardCode}
        className="cursor-pointer rounded-full bg-orange py-4 text-center text-[14px] tracking-[0.06em] text-white uppercase transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {submitting ? t("roastery.sample.submitting", "Sending…") : t("roastery.sample.submit")}
      </button>
    </form>
  );
}
