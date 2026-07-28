"use client";

import { useI18n } from "@/i18n/use-locale";

export function Footer() {
  const { t } = useI18n();

  return (
    <footer className="flex flex-wrap items-end justify-between gap-10 border-t border-border bg-alt px-14 py-14">
      <div className="font-display text-[44px] text-ink">{t("footer.tagline")}</div>
      <div className="text-right font-mono text-[13px] leading-[1.8] text-body-muted">
        49 Ngô Thời Nhiệm, Quận 3
        <br />
        @epiccoffeeroaster · epiccoffee.com.vn · 7:00–22:30
      </div>
    </footer>
  );
}
