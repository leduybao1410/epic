"use client";

import { useMemo, useState } from "react";
import { coffeeFilters, tagColors, type Bean } from "@/lib/data";
import { useCart } from "@/components/CartContext";
import { useI18n } from "@/i18n/use-locale";

export function CoffeeShop({ beans, loadError }: { beans: Bean[]; loadError: boolean }) {
  const [active, setActive] = useState<(typeof coffeeFilters)[number]>("All");
  const { addToBag } = useCart();
  const { t } = useI18n();

  const visibleBeans = useMemo(
    () => (active === "All" ? beans : beans.filter((b) => b.tag === active)),
    [active, beans],
  );

  return (
    <div>
      <div className="border-b border-border px-14 pt-[76px] pb-10">
        <div className="font-mono text-[13px] tracking-[0.16em] text-orange-dark uppercase">
          {t("coffee.eyebrow")}
        </div>
        <h1 className="my-[14px] font-display text-[68px] leading-[1.02] font-normal">
          {t("coffee.title")}
        </h1>
        <p className="max-w-[620px] text-[17px] leading-[1.6] text-body">
          {t("coffee.body")}
        </p>
        <div className="mt-[30px] flex flex-wrap gap-[10px]">
          {coffeeFilters.map((f) => {
            const isActive = active === f;
            return (
              <button
                key={f}
                type="button"
                onClick={() => setActive(f)}
                className={`cursor-pointer border border-border-strong px-[18px] py-[9px] font-mono text-[12px] tracking-[0.06em] uppercase transition-colors ${
                  isActive
                    ? "border-ink bg-ink text-kraft"
                    : "bg-transparent text-[#3a3226] hover:border-ink"
                }`}
              >
                {t(`coffee.filters.${f}`)}
              </button>
            );
          })}
        </div>
      </div>

      {loadError && beans.length === 0 ? (
        <p className="px-14 py-16 text-[15px] text-orange-dark">{t("coffee.loadError")}</p>
      ) : (
        <div className="grid grid-cols-1 gap-x-7 gap-y-8 px-14 pt-12 pb-24 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
          {visibleBeans.map((b) => (
            <BeanCard key={b.slug} bean={b} onAdd={() => addToBag(b)} />
          ))}
        </div>
      )}
    </div>
  );
}

function BeanCard({ bean, onAdd }: { bean: Bean; onAdd: () => void }) {
  const { t } = useI18n();

  return (
    <div>
      <div
        className="relative flex aspect-[4/5] items-center justify-center overflow-hidden font-mono text-[12px] text-[#a89a7f]"
        style={{
          backgroundImage: bean.image
            ? undefined
            : "repeating-linear-gradient(38deg, #e6dcc7 0 12px, #efe7d6 12px 24px)",
          opacity: bean.inStock ? 1 : 0.5,
        }}
      >
        {bean.image ? (
          // Product photos are served from the shop owner's own
          // WordPress/WooCommerce site, whose domain isn't known at build
          // time (it comes from the WC_URL env var), so next/image's static
          // remotePatterns allowlist doesn't fit here.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={bean.image}
            alt={bean.name}
            className="h-full w-full object-cover"
            loading="lazy"
          />
        ) : (
          <span>[ bag — {bean.name} ]</span>
        )}
        <span
          className="absolute top-3 left-3 px-[9px] py-1 text-[10px] tracking-[0.1em] text-white"
          style={{ backgroundColor: tagColors[bean.tag] }}
        >
          {t(`coffee.filters.${bean.tag}`)}
        </span>
        {!bean.inStock && (
          <span className="absolute top-3 right-3 bg-ink px-[9px] py-1 text-[10px] tracking-[0.1em] text-kraft uppercase">
            {t("coffee.outOfStock")}
          </span>
        )}
      </div>
      <div className="mt-4 font-mono text-[11px] tracking-[0.12em] text-orange-dark">
        {bean.origin}
      </div>
      <div className="mt-1 mb-0.5 font-display text-[26px]">{bean.name}</div>
      <div className="min-h-[38px] text-[13px] leading-[1.5] text-body-muted">
        {t(`products.${bean.slug}.notes`, bean.notes)}
      </div>
      <div className="mt-3 flex items-center justify-between border-t border-border pt-3">
        <span className="font-mono text-[15px]">{bean.price}</span>
        <button
          type="button"
          onClick={onAdd}
          disabled={!bean.inStock}
          className="cursor-pointer text-[12px] tracking-[0.08em] text-orange uppercase hover:text-ink disabled:cursor-not-allowed disabled:text-body-muted disabled:hover:text-body-muted"
        >
          {bean.inStock ? t("coffee.addToBag") : t("coffee.outOfStock")}
        </button>
      </div>
    </div>
  );
}
