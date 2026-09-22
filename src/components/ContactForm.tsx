"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useI18n } from "@/i18n/use-locale";
import { HCMC_PROVINCE_NAME, isHoChiMinhProvince } from "@/lib/data";
import { Turnstile } from "@/components/Turnstile";
import {
  NewWardSelect,
  addressSelectClassName,
} from "@/components/VietnamNewAddressSelect";
import { trackLead } from "@/lib/analytics";

const inputClasses =
  "w-full rounded-lg border border-border-strong bg-kraft text-ink placeholder:text-body-muted px-[14px] py-[12px] text-[15px] font-sans focus:outline-2 focus:outline-orange focus:-outline-offset-1";

/** Vietnam mobile number: exactly 10 digits, starting with 0. */
const PHONE_RE = /^0\d{9}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

export function ContactForm() {
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(false);
  const [phoneError, setPhoneError] = useState(false);
  const [emailError, setEmailError] = useState(false);
  const [addressError, setAddressError] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [captchaKey, setCaptchaKey] = useState(0);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [directConsult, setDirectConsult] = useState(false);
  const [provinceCode, setProvinceCode] = useState("");
  const [provinceName, setProvinceName] = useState("");
  const [wardCode, setWardCode] = useState("");
  const [wardName, setWardName] = useState("");
  const [street, setStreet] = useState("");
  const [message, setMessage] = useState("");
  const [provinceError, setProvinceError] = useState(false);
  const { t } = useI18n();

  // Suffix for the optional fields, e.g. "Email (optional)".
  const optional = t("contact.form.optional", "(optional)");

  // Direct consultations are HCMC-only, so the city is fixed — resolve its
  // province code from the same bundled list the ward picker uses (needed to
  // load HCMC's wards) and lock the field, rather than asking the visitor to
  // pick a city that could only ever be one value.
  useEffect(() => {
    if (!directConsult || provinceCode) return;
    let cancelled = false;
    fetch("/api/viettelpost/new-provinces")
      .then((r) => r.json())
      .then((data: { code: string; name: string }[]) => {
        if (cancelled) return;
        const hcmc = Array.isArray(data)
          ? data.find((p) => isHoChiMinhProvince(p.name))
          : undefined;
        if (hcmc) {
          setProvinceCode(hcmc.code);
          setProvinceName(hcmc.name);
          setProvinceError(false);
        } else {
          setProvinceError(true);
        }
      })
      .catch(() => {
        if (!cancelled) setProvinceError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [directConsult, provinceCode]);

  // Derived (not stored) so no setState fires synchronously in the effect.
  const provinceLoading = directConsult && provinceCode === "" && !provinceError;

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting) return;

    if (!turnstileToken) {
      setError(true);
      return;
    }

    const normalizedPhone = normalizePhone(phone);
    if (!PHONE_RE.test(normalizedPhone)) {
      setPhoneError(true);
      return;
    }
    if (email !== "" && !EMAIL_RE.test(email)) {
      setEmailError(true);
      return;
    }
    // A direct consultation is HCMC-only and needs a full address.
    if (
      directConsult &&
      (provinceName === "" ||
        wardName === "" ||
        street.trim() === "" ||
        !isHoChiMinhProvince(provinceName))
    ) {
      setAddressError(true);
      return;
    }

    setError(false);
    setPhoneError(false);
    setEmailError(false);
    setAddressError(false);
    setSubmitting(true);
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          phone: normalizedPhone,
          directConsult,
          province: directConsult ? provinceName : "",
          ward: directConsult ? wardName : "",
          street: directConsult ? street : "",
          message,
          turnstileToken,
        }),
      });
      if (!res.ok) {
        throw new Error(`Contact submit failed (HTTP ${res.status})`);
      }
      setSubmitted(true);
      trackLead("contact", { direct_consult: directConsult });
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
        {t("contact.form.success")}
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-[14px]">
      <Field label={t("contact.form.name")}>
        <input
          name="name"
          autoComplete="name"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t("contact.form.namePlaceholder", "Nguyễn Văn A")}
          className={inputClasses}
        />
      </Field>

      <Field label={`${t("contact.form.email")} ${optional}`}>
        <input
          name="email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (emailError) setEmailError(false);
          }}
          aria-invalid={emailError}
          placeholder={t("contact.form.emailPlaceholder", "you@email.com")}
          className={inputClasses}
        />
        {emailError && (
          <span role="alert" className="mt-1 block text-[12px] leading-[1.5] text-orange-dark">
            {t("contact.form.errorEmail")}
          </span>
        )}
      </Field>

      <Field label={t("contact.form.phone")}>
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
          placeholder={t("contact.form.phonePlaceholder", "0901234567")}
          className={inputClasses}
        />
        {phoneError && (
          <span role="alert" className="mt-1 block text-[12px] leading-[1.5] text-orange-dark">
            {t("contact.form.errorPhone")}
          </span>
        )}
      </Field>

      <label className="flex items-start gap-3 rounded-lg border border-border-strong px-[14px] py-[12px]">
        <input
          type="checkbox"
          name="directConsult"
          checked={directConsult}
          onChange={(e) => {
            setDirectConsult(e.target.checked);
            if (addressError) setAddressError(false);
          }}
          className="mt-[2px] h-[18px] w-[18px] shrink-0 accent-orange"
        />
        <span className="text-[14px] leading-[1.6] text-ink">
          {t("contact.form.directConsult")}
          <span className="mt-1 block text-[12px] leading-[1.5] text-body-muted">
            {t("contact.form.directConsultHint")}
          </span>
        </span>
      </label>

      {directConsult && (
        <div className="grid gap-[14px] rounded-lg border border-border-strong bg-alt/50 p-[14px]">
          <Field label={t("contact.form.province")}>
            <input
              type="text"
              value={provinceName || HCMC_PROVINCE_NAME}
              readOnly
              aria-readonly="true"
              className={`${addressSelectClassName} cursor-not-allowed bg-alt/60`}
            />
          </Field>
          {provinceError && (
            <span role="alert" className="block text-[12px] leading-[1.5] text-orange-dark">
              {t("contact.form.errorProvince")}
            </span>
          )}

          <Field label={t("contact.form.ward")}>
            {provinceCode === "" ? (
              <select disabled value="" className={addressSelectClassName}>
                <option value="">
                  {provinceLoading
                    ? t("contact.form.loadingProvince", "Loading…")
                    : t("contact.form.selectWardFirst")}
                </option>
              </select>
            ) : (
              <NewWardSelect
                key={provinceCode}
                provinceId={provinceCode}
                value={wardCode}
                onChange={(code, ward) => {
                  setWardCode(code);
                  setWardName(ward);
                }}
                placeholder={t("contact.form.searchWard")}
              />
            )}
          </Field>

          <Field label={t("contact.form.street")}>
            <input
              name="street"
              autoComplete="street-address"
              value={street}
              onChange={(e) => setStreet(e.target.value)}
              placeholder={t("contact.form.streetPlaceholder")}
              className={inputClasses}
            />
          </Field>

          {addressError && (
            <span role="alert" className="block text-[12px] leading-[1.5] text-orange-dark">
              {t("contact.form.errorAddress")}
            </span>
          )}
        </div>
      )}

      <Field label={`${t("contact.form.message")} ${optional}`}>
        <textarea
          name="message"
          rows={3}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder={t("contact.form.messagePlaceholder")}
          className={`${inputClasses} resize-none`}
        />
      </Field>

      <Turnstile key={captchaKey} action="contact" onVerify={setTurnstileToken} />
      {error && (
        <p role="alert" className="text-[13px] leading-[1.6] text-orange-dark">
          {t("contact.form.error")}
        </p>
      )}
      <button
        type="submit"
        disabled={
          submitting ||
          !turnstileToken ||
          (directConsult && (provinceCode === "" || wardCode === "" || street.trim() === ""))
        }
        className="cursor-pointer rounded-full bg-orange py-4 text-center text-[14px] tracking-[0.06em] text-white uppercase transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {submitting ? t("contact.form.submitting", "Sending…") : t("contact.form.submit")}
      </button>
    </form>
  );
}
