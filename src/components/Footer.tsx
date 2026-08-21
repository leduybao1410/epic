"use client";

import { useI18n } from "@/i18n/use-locale";
import { NewsletterSubscribe } from "@/components/NewsletterSubscribe";

export function Footer() {
  const { t } = useI18n();

  return (
    <footer className="flex flex-wrap items-end justify-between gap-10 border-t border-border bg-alt px-14 py-14">
      <div className="font-display text-[44px] text-ink">{t("footer.tagline")}</div>
      <div className="flex flex-col items-end gap-8">
        <div className="w-full max-w-[420px] text-left">
          <p className="font-mono text-[12px] tracking-[0.1em] text-orange-dark uppercase">
            {t("footer.newsletter.eyebrow")}
          </p>
          <p className="mt-2 font-display text-[20px] text-ink">{t("footer.newsletter.title")}</p>
          <p className="mt-1 text-[13px] leading-[1.7] text-body-muted">
            {t("footer.newsletter.body")}
          </p>
          <NewsletterSubscribe />
        </div>
        <div className="text-right font-mono text-[13px] leading-[1.8] text-body-muted">
          49 Ngô Thời Nhiệm, Quận 3
          <br />
          @epiccoffeeroaster · epiccoffee.com.vn · 7:00–22:30
        </div>
      </div>
    </footer>
  );
}
