"use client";

import { useState, type FormEvent } from "react";
import { useI18n } from "@/i18n/use-locale";

const inputClasses =
  "bg-panel-alt border border-panel-border text-kraft placeholder:text-body-muted px-[18px] py-[15px] text-[15px] font-sans rounded-lg focus:outline-2 focus:outline-orange focus:-outline-offset-1";

export function WholesaleForm() {
  const [submitted, setSubmitted] = useState(false);
  const { t } = useI18n();

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitted(true);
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
        name="contact"
        placeholder={t("wholesale.contact.formContact")}
        required
        className={inputClasses}
      />
      <textarea
        name="details"
        placeholder={t("wholesale.contact.formMessage")}
        rows={3}
        className={`${inputClasses} resize-none`}
      />
      <button
        type="submit"
        className="cursor-pointer rounded-full bg-orange py-4 text-center text-[14px] tracking-[0.06em] text-white uppercase transition-opacity hover:opacity-90"
      >
        {t("wholesale.contact.submit")}
      </button>
    </form>
  );
}
