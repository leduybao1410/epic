"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { Bean, BrewMethod } from "@/lib/data";
import { BREW_METHOD_OPTIONS } from "@/lib/data";
import { useI18n } from "@/i18n/use-locale";
import { useLocalizedPath } from "@/hooks/useLocalizedPath";
import { HomeProductCard } from "@/components/HomeProductCard";
import { ProductListAnalytics } from "@/components/ProductListAnalytics";

/**
 * How many cards the fallback (untagged) grid shows at most. When a tab has
 * no tagged matches we previously fell back to the ENTIRE catalog — every
 * bean rendered as a full HomeProductCard (image + quick-view modal), which
 * on a ~30-product catalog added hundreds of DOM nodes and heavy below-fold
 * work to the homepage (see PAGESPEED_PLAN.md). The section's job is to show
 * *enough* to be useful and then hand off to /coffee, which is what the
 * "view all" link already does.
 */
const FALLBACK_LIMIT = 10;

/**
 * Homepage "shop by how you brew" section — replaces the old sales-ranked
 * Best Sellers grid with a customer-experience-first pick: three tabs
 * (Pour Over / Phin / Cold Brew) that filter the catalog by each bean's
 * `brewMethods` (see BREW_METHOD_OPTIONS in lib/data.ts, backed by a
 * WooCommerce tag of the same slug — assigned per product in wp-admin).
 *
 * Fallback behaviour: whenever the ACTIVE tab's filtered result is empty
 * (either because nothing has been tagged for it yet, or a tag is still
 * sparsely assigned), the grid falls back to the first `FALLBACK_LIMIT`
 * beans of the catalog rather than rendering an empty section — a homepage
 * should never look broken while tagging is in progress. Once products are
 * tagged for real, a tab with genuine matches shows only those.
 */
export function BrewMethodShowcase({ beans }: { beans: Bean[] }) {
  const [active, setActive] = useState<BrewMethod>(BREW_METHOD_OPTIONS[0].value);
  const { t } = useI18n();
  const localizedPath = useLocalizedPath();

  const filtered = useMemo(() => beans.filter((b) => b.brewMethods.includes(active)), [
    beans,
    active,
  ]);
  const visible = filtered.length > 0 ? filtered : beans.slice(0, FALLBACK_LIMIT);
  const activeOption = BREW_METHOD_OPTIONS.find((o) => o.value === active)!;

  if (beans.length === 0) return null;

  return (
    <div className="cv-auto px-5 md:px-14 pb-[90px]">
      <div className="mb-4 flex items-baseline justify-between border-t border-border pt-[30px]">
        <h2 className="font-display text-[40px] font-normal">
          {t("home.brewShowcase.title", "Shop by how you brew")}
        </h2>
        <Link
          href={localizedPath("/coffee")}
          className="text-[14px] tracking-[0.06em] text-orange-dark uppercase hover:text-ink"
        >
          {t("home.brewShowcase.viewAll", "View all 10 labels →")}
        </Link>
      </div>
      <p className="mb-7 max-w-[560px] text-[15px] leading-[1.6] text-body-muted">
        {t(
          "home.brewShowcase.body",
          "Pour over, phin, or cold brew — pick how you make coffee at home and we'll point you to the beans suited for it.",
        )}
      </p>
      <div className="mb-9 flex flex-wrap gap-[10px]">
        {BREW_METHOD_OPTIONS.map((opt) => {
          const isActive = active === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => setActive(opt.value)}
              className={`cursor-pointer rounded-full border border-border-strong px-[18px] py-[9px] font-mono text-[12px] tracking-[0.06em] uppercase transition-colors ${
                isActive
                  ? "border-ink bg-ink text-kraft"
                  : "bg-transparent text-body hover:border-ink"
              }`}
            >
              {t(opt.labelKey, opt.fallback)}
            </button>
          );
        })}
      </div>
      <div className="grid grid-cols-1 gap-7 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {visible.map((b) => (
          <HomeProductCard
            key={b.slug}
            bean={b}
            listName={`Shop by brew · ${activeOption.fallback}`}
          />
        ))}
      </div>
      <ProductListAnalytics beans={visible} listName={`Shop by brew · ${activeOption.fallback}`} />
    </div>
  );
}
