"use client";

import { useEffect, useRef, useState } from "react";
import type { Bean, GrindType } from "@/lib/data";
import { DEFAULT_GRIND, GRIND_OPTIONS, PACK_OPTIONS } from "@/lib/data";
import { useCart } from "@/components/CartContext";
import { useI18n } from "@/i18n/use-locale";
import { formatVnd, parseVndPrice } from "@/lib/currency";

/**
 * The interactive half of the product detail page: grind-type selector,
 * pack-size selector, and add-to-bag button. Split out as its own client
 * component (mirroring BeanCard's justAdded pattern in CoffeeShop.tsx) so
 * the rest of the page — image, copy, description, related products — can
 * stay a plain server component.
 *
 * Pack size doubles as the cart line's quantity (see PACK_OPTIONS in
 * src/lib/data.ts) — there's no separate WooCommerce bundle SKU, so "2
 * Túi 250g" is just quantity 2 of the same product, priced and weighed
 * exactly like any other quantity-2 line. Grind type never changes price;
 * it's carried through checkout purely as a prep note for the roastery
 * (see resolveCartLines in src/lib/cart.ts).
 */
export function ProductPurchase({ bean }: { bean: Bean }) {
  const { addToBag } = useCart();
  const { t } = useI18n();
  const [grind, setGrind] = useState<GrindType>(DEFAULT_GRIND);
  const [packSize, setPackSize] = useState<number>(PACK_OPTIONS[0]?.value ?? 1);
  const [justAdded, setJustAdded] = useState(false);
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (resetTimer.current) clearTimeout(resetTimer.current);
    };
  }, []);

  function handleAdd() {
    addToBag(bean, packSize, grind);
    setJustAdded(true);
    if (resetTimer.current) clearTimeout(resetTimer.current);
    resetTimer.current = setTimeout(() => setJustAdded(false), 1500);
  }

  const totalPrice = formatVnd(parseVndPrice(bean.price) * packSize);
  const label = !bean.inStock
    ? t("coffee.outOfStock")
    : justAdded
      ? t("coffee.added", "Added ✓")
      : `${t("productDetail.addToBag", "Add to bag")} — ${totalPrice}`;

  return (
    <div className="space-y-5">
      <div>
        <div className="mb-2 font-mono text-[12px] tracking-[0.08em] text-body-muted uppercase">
          {t("productDetail.grindLabel", "Grind")}
        </div>
        <div className="flex flex-wrap gap-2">
          {GRIND_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setGrind(opt.value)}
              disabled={!bean.inStock}
              aria-pressed={grind === opt.value}
              className={`cursor-pointer rounded-full border px-4 py-2 text-[13px] transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                grind === opt.value
                  ? "border-ink bg-ink text-kraft"
                  : "border-border-strong text-ink hover:border-ink"
              }`}
            >
              {t(opt.labelKey, opt.fallback)}
            </button>
          ))}
        </div>
      </div>

      {/* Only rendered once there's an actual choice to make — right now
          PACK_OPTIONS has a single "1 Túi 250g" entry, so this whole block
          is skipped (packSize is still set from it, just not user-facing). */}
      {PACK_OPTIONS.length > 1 && (
        <div>
          <div className="mb-2 font-mono text-[12px] tracking-[0.08em] text-body-muted uppercase">
            {t("productDetail.packLabel", "Pack size")}
          </div>
          <div className="flex flex-wrap gap-2">
            {PACK_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setPackSize(opt.value)}
                disabled={!bean.inStock}
                aria-pressed={packSize === opt.value}
                className={`cursor-pointer rounded-full border px-4 py-2 text-[13px] transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                  packSize === opt.value
                    ? "border-ink bg-ink text-kraft"
                    : "border-border-strong text-ink hover:border-ink"
                }`}
              >
                {t(opt.labelKey, opt.fallback)}
              </button>
            ))}
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={handleAdd}
        disabled={!bean.inStock}
        aria-live="polite"
        className={`inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full px-8 py-[16px] text-[13px] tracking-[0.08em] uppercase transition-all duration-200 active:scale-95 disabled:cursor-not-allowed disabled:bg-alt disabled:text-body-muted ${
          justAdded ? "bg-ink text-kraft" : "bg-orange text-white hover:opacity-90"
        }`}
      >
        {label}
      </button>
    </div>
  );
}
