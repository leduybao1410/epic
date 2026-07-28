"use client";

import { useState, type FormEvent } from "react";

const inputClasses =
  "bg-panel-alt border border-panel-border text-kraft placeholder:text-body-muted px-[18px] py-[15px] text-[15px] font-sans focus:outline-2 focus:outline-orange focus:-outline-offset-1";

export function WholesaleForm() {
  const [submitted, setSubmitted] = useState(false);

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitted(true);
  }

  if (submitted) {
    return (
      <div className="border border-panel-border px-[18px] py-8 text-[15px] leading-[1.7]">
        Thanks — we&rsquo;ve got your details and will follow up with a
        sample kit and pricing shortly.
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-[14px]">
      <input
        name="businessName"
        placeholder="Business name"
        required
        className={inputClasses}
      />
      <input
        name="contact"
        placeholder="Email or Zalo"
        required
        className={inputClasses}
      />
      <textarea
        name="details"
        placeholder="What do you need?"
        rows={3}
        className={`${inputClasses} resize-none`}
      />
      <button
        type="submit"
        className="cursor-pointer bg-orange py-4 text-center text-[14px] tracking-[0.06em] text-white uppercase transition-opacity hover:opacity-90"
      >
        Request pricing
      </button>
    </form>
  );
}
