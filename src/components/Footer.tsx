"use client";

import Link from "next/link";
import { useI18n } from "@/i18n/use-locale";
import { useLocalizedPath } from "@/hooks/useLocalizedPath";
import { GA_MEASUREMENT_ID, openAnalyticsConsent } from "@/lib/analytics";
import { NewsletterSubscribe } from "@/components/NewsletterSubscribe";
import { PreferredSourceButton } from "@/components/PreferredSourceButton";

const policies = [
  { href: "/shipping", key: "shipping" },
  { href: "/returns", key: "returns" },
  { href: "/warranty", key: "warranty" },
  { href: "/terms", key: "terms" },
  { href: "/payment", key: "payment" },
];

export function Footer() {
  const { t } = useI18n();
  const localizedPath = useLocalizedPath();

  return (
    <footer className="border-t border-border bg-alt px-5 md:px-14 py-14">
      <div className="flex flex-col gap-16">
        <div className="flex flex-wrap items-start justify-between gap-10">
          <p className="font-display text-[44px] leading-[1.05] text-ink">
            {t("footer.tagline")}
          </p>
          <div className="w-full max-w-[420px]">
            <p className="font-mono text-[12px] tracking-[0.1em] text-orange-dark uppercase">
              {t("footer.newsletter.eyebrow")}
            </p>
            <p className="mt-2 font-display text-[20px] text-ink">
              {t("footer.newsletter.title")}
            </p>
            <p className="mt-1 text-[13px] leading-[1.7] text-body-muted">
              {t("footer.newsletter.body")}
            </p>
            <NewsletterSubscribe />
          </div>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-10 border-t border-border pt-10">
          <div className="flex flex-col gap-[6px]">
            <PreferredSourceButton />

            <Link
              href={localizedPath("/track")}
              className="font-mono text-[12px] tracking-[0.08em] text-orange uppercase transition-colors hover:text-ink"
            >
              {t("footer.track")}
            </Link>
            <div className="mt-2 flex flex-col gap-[6px]">
              <div className="font-mono text-[11px] tracking-[0.1em] text-muted uppercase">
                {t("footer.policies.title")}
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                {policies.map((p) => (
                  <Link
                    key={p.key}
                    href={localizedPath(p.href)}
                    className="font-mono text-[12px] tracking-[0.08em] text-body-muted transition-colors hover:text-orange"
                  >
                    {t(`footer.policies.${p.key}`)}
                  </Link>
                ))}
              </div>
            </div>

            {/* Analytics consent entry point. It used to float sticky in the
                bottom-left corner on every page; living in the footer keeps the
                choice reachable without a permanent overlay. */}
            {GA_MEASUREMENT_ID && (
              <button
                type="button"
                onClick={() => openAnalyticsConsent()}
                className="mt-2 self-start font-mono text-[12px] tracking-[0.08em] text-body-muted transition-colors hover:text-orange"
              >
                {t("footer.cookieSettings", "Cookie settings")}
              </button>
            )}
          </div>

          <div className="flex flex-col gap-6 text-right">
            <div className="flex flex-col items-end gap-[6px]">
              <div className="font-mono text-[11px] tracking-[0.1em] text-muted uppercase">
                {t("footer.cafeLabel")}
              </div>
              <Link
                href="https://www.google.com/maps/place/Epic+Coffee+Roaster/@10.7787483,106.6856555,17z/data=!3m1!4b1!4m6!3m5!1s0x31752f8a4b013a8b:0x11e7b143f460aa78!8m2!3d10.7787483!4d106.6882304!16s%2Fg%2F11h1rrnm65?entry=ttu&g_ep=EgoyMDI2MDgxOS4wIKXMDSoASAFQAw%3D%3D"
                target="_blank"
                rel="noopener noreferrer"
                className="text-right text-body-muted transition-colors hover:text-orange"
              >
                49 Ngô Thời Nhiệm, Quận 3
              </Link>
              <div className="text-body-muted">
                @epiccoffeeroaster · epiccoffee.com.vn · 7:00–22:30
              </div>
            </div>
            <div className="flex flex-col items-end gap-[6px]">
              <div className="font-mono text-[11px] tracking-[0.1em] text-muted uppercase">
                {t("footer.roasteryLabel")}
              </div>
              <Link
                href="https://www.google.com/maps/place/Epic+Coffee+Roaster+-+X%C6%B0%E1%BB%9Fng+s%E1%BA%A3n+xu%E1%BA%A5t/@10.7770669,106.596937,18.97z/data=!4m15!1m8!3m7!1s0x31752c6907b4fc9f:0xe5833d8592cd3ff0!2zNTQvMjEgQW8gxJDDtGksIELDrG5oIFRy4buLIMSQw7RuZywgSOG7kyBDaMOtIE1pbmgsIFZpZXRuYW0!3b1!8m2!3d10.775968!4d106.5973396!16s%2Fg%2F11ldp86dp9!3m5!1s0x31752df3b40bf17b:0x7167d0da98fc9c4e!8m2!3d10.777816!4d106.5975882!16s%2Fg%2F11m7bptdk1?entry=ttu&g_ep=EgoyMDI2MDgxOS4wIKXMDSoASAFQAw%3D%3D"
                target="_blank"
                rel="noopener noreferrer"
                className="text-right text-body-muted transition-colors hover:text-orange"
              >
                54/8 Ao Đôi, Bình Hưng Hòa, Hồ Chí Minh, Vietnam
              </Link>
              <div className="text-body-muted">0528 390 442 - Bảo</div>
              <div className="text-body-muted">
                WhatsApp{" "}
                <Link
                  href="https://wa.me/84528390442"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="transition-colors hover:text-orange"
                >
                  (+84)528390442
                </Link>
                {" · "}Telegram{" "}
                <Link
                  href="https://t.me/+84528390442"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="transition-colors hover:text-orange"
                >
                  (+84)528390442
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
