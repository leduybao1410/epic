import Link from "next/link";
import { LuCoffee, LuFlame, LuPackage, LuStore, LuGraduationCap, LuWrench } from "react-icons/lu";
import { t, getTranslations } from "@/i18n/locales";

const services = [
  { key: "retail", icon: LuCoffee },
  { key: "b2bRoasting", icon: LuFlame },
  { key: "oem", icon: LuPackage },
  { key: "cafeSetup", icon: LuStore },
  { key: "training", icon: LuGraduationCap },
  { key: "equipment", icon: LuWrench },
] as const;

export function PostServicesFooter({
  dict,
  ctaHref,
  ctaLabel,
}: {
  dict: ReturnType<typeof getTranslations>;
  ctaHref?: string;
  ctaLabel?: string;
}) {
  return (
    <div className="mt-12 rounded-2xl border border-border bg-alt px-7 py-8">
      <div className="font-mono text-[11px] tracking-[0.1em] text-orange-dark uppercase">
        {t(dict, "news.postFooter.eyebrow")}
      </div>
      <p className="mt-2 font-display text-[22px] text-ink">
        {t(dict, "news.postFooter.title")}
      </p>
      <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {services.map((s) => {
          const Icon = s.icon;
          return (
            <div
              key={s.key}
              className="flex items-center gap-3 rounded-xl border border-border bg-kraft px-4 py-3"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-orange-light text-orange-dark">
                <Icon size={16} />
              </span>
              <span className="text-[13px] leading-[1.5] text-body">
                {t(dict, `news.postFooter.services.${s.key}`)}
              </span>
            </div>
          );
        })}
      </div>
      {ctaHref && (
        <Link
          href={ctaHref}
          className="mt-7 inline-flex cursor-pointer items-center justify-center gap-2 rounded-full bg-orange px-8 py-[14px] text-[13px] tracking-[0.08em] text-white uppercase transition-opacity hover:opacity-90"
        >
          {ctaLabel ?? t(dict, "news.postFooter.cta")}
        </Link>
      )}
    </div>
  );
}
