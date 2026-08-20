"use client";

import { useCart } from "@/components/CartContext";
import { useI18n } from "@/i18n/use-locale";
import { useLocalizedPath } from "@/hooks/useLocalizedPath";
import { formatVnd, parseVndPrice } from "@/lib/currency";
import Link from "next/link";

export default function CartPage() {
  const { items, subtotal, updateQuantity, removeItem } = useCart();
  const { t } = useI18n();
  const localizedPath = useLocalizedPath();

  return (
    <div className="px-14 pt-[76px] pb-24">
      <h1 className="mb-10 font-display text-[52px] leading-[1.02] font-normal">
        {t("cart.title")}
      </h1>

      {items.length === 0 ? (
        <div className="max-w-[520px]">
          <p className="text-[15px] text-body-muted">{t("cart.empty")}</p>
          <Link
            href={localizedPath("/coffee")}
            className="mt-4 inline-block text-[13px] tracking-[0.08em] text-orange uppercase hover:text-ink"
          >
            {t("cart.browse")}
          </Link>
        </div>
      ) : (
        <div className="max-w-[720px]">
          <div className="divide-y divide-border border-t border-b border-border">
            {items.map(({ bean, quantity }) => (
              <div key={bean.slug} className="flex items-center gap-6 py-5">
                <div
                  className="h-[64px] w-[52px] shrink-0 overflow-hidden"
                  style={
                    bean.image
                      ? undefined
                      : {
                          backgroundImage:
                            "repeating-linear-gradient(38deg, #e6dcc7 0 8px, #efe7d6 8px 16px)",
                        }
                  }
                >
                  {bean.image && (
                    // Product photos are served from the shop owner's own
                    // WordPress/WooCommerce site, whose domain isn't known at
                    // build time (it comes from the WC_URL env var), so
                    // next/image's static remotePatterns allowlist doesn't
                    // fit here — same reasoning as CoffeeShop.tsx.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={bean.image}
                      alt={bean.name}
                      className="h-full w-full object-cover"
                      loading="lazy"
                    />
                  )}
                </div>
                <div className="flex-1">
                  <div className="font-display text-[20px]">{bean.name}</div>
                  <div className="font-mono text-[13px] text-body-muted">
                    {bean.price}
                  </div>
                </div>
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={quantity}
                  onChange={(e) =>
                    updateQuantity(bean.slug, Number(e.target.value) || 1)
                  }
                  className="w-[64px] border border-border-strong bg-transparent px-2 py-2 text-center font-mono text-[14px]"
                  aria-label={t("cart.quantity")}
                />
                <div className="w-[110px] text-right font-mono text-[15px]">
                  {formatVnd(parseVndPrice(bean.price) * quantity)}
                </div>
                <button
                  type="button"
                  onClick={() => removeItem(bean.slug)}
                  className="cursor-pointer font-mono text-[11px] tracking-[0.08em] text-body-muted uppercase hover:text-orange"
                >
                  {t("cart.remove")}
                </button>
              </div>
            ))}
          </div>

          <div className="mt-8 flex items-center justify-between">
            <span className="font-mono text-[13px] tracking-[0.08em] text-body-muted uppercase">
              {t("cart.subtotal")}
            </span>
            <span className="font-mono text-[22px]">{formatVnd(subtotal)}</span>
          </div>

          <Link
            href={localizedPath("/checkout")}
            className="mt-8 inline-block cursor-pointer border-[1.5px] border-ink px-[26px] py-[13px] text-[13px] tracking-[0.08em] text-ink uppercase transition-colors hover:bg-ink hover:text-kraft"
          >
            {t("cart.checkoutBtn")}
          </Link>
        </div>
      )}
    </div>
  );
}
