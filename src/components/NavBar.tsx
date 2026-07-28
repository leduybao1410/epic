"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { navItems } from "@/lib/data";
import { useCart } from "@/components/CartContext";
import { useI18n } from "@/i18n/use-locale";
import { useLocalizedPath } from "@/hooks/useLocalizedPath";
import { stripLocaleSegment } from "@/i18n/paths";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";

export function NavBar() {
  const pathname = usePathname();
  const { count } = useCart();
  const { t } = useI18n();
  const localizedPath = useLocalizedPath();
  const activePath = stripLocaleSegment(pathname);

  return (
    <nav className="sticky top-0 z-[100] flex items-center justify-between gap-6 border-b border-border bg-kraft/92 px-14 py-[22px] backdrop-blur-md">
      <Link
        href={localizedPath("/")}
        className="font-display text-[28px] font-semibold tracking-[0.02em] text-ink"
      >
        EPIC{" "}
        <span className="font-sans text-[13px] font-medium tracking-[0.32em] text-[#7a6f5c]">
          COFFEE ROASTER
        </span>
      </Link>

      <div className="hidden items-center gap-8 text-sm tracking-[0.05em] md:flex">
        {navItems.map((item) => {
          const active = activePath === item.href;
          return (
            <Link
              key={item.href}
              href={localizedPath(item.href)}
              className={`border-b-2 pb-[3px] transition-colors ${
                active
                  ? "border-orange text-orange"
                  : "border-transparent text-[#3a3226] hover:text-orange"
              }`}
            >
              {t(`nav.${item.key}`)}
            </Link>
          );
        })}
      </div>

      <div className="flex items-center gap-5">
        <LanguageSwitcher />
        <Link
          href={localizedPath("/coffee")}
          className="relative border-[1.5px] border-ink px-[22px] py-[10px] text-[13px] tracking-[0.08em] text-ink uppercase transition-colors hover:bg-ink hover:text-kraft"
        >
          {t("nav.shopBtn")}
          {count > 0 && (
            <span className="absolute -top-2 -right-2 flex h-5 w-5 items-center justify-center rounded-full bg-orange font-mono text-[11px] text-white">
              {count}
            </span>
          )}
        </Link>
      </div>
    </nav>
  );
}
