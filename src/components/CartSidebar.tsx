"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useCart } from "@/components/CartContext";
import { useI18n } from "@/i18n/use-locale";
import { useLocalizedPath } from "@/hooks/useLocalizedPath";
import { formatVnd, parseVndPrice } from "@/lib/currency";
import { GRIND_OPTIONS, PACK_OPTIONS } from "@/lib/data";

/**
 * Slide-out cart panel, shared across every page via CartProvider's
 * isSidebarOpen state. Opens automatically on addToBag() (see
 * CartContext.tsx) and can also be toggled from the nav's Bag control.
 * Kept mounted at all times (not conditionally rendered) so the
 * slide/fade transition can play in both directions.
 */
export function CartSidebar() {
  const { items, subtotal, updateQuantity, updateGrind, removeItem, isSidebarOpen, closeSidebar } =
    useCart();
  const { t } = useI18n();
  const localizedPath = useLocalizedPath();

  useEffect(() => {
    if (!isSidebarOpen) return;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, [isSidebarOpen]);

  useEffect(() => {
    if (!isSidebarOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") closeSidebar();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isSidebarOpen, closeSidebar]);

  return (
    <div
      className={`fixed inset-0 z-[200] ${isSidebarOpen ? "" : "pointer-events-none"}`}
      aria-hidden={!isSidebarOpen}
    >
      <div
        onClick={closeSidebar}
        aria-hidden="true"
        className={`absolute inset-0 bg-ink/40 transition-opacity duration-300 ${isSidebarOpen ? "opacity-100" : "opacity-0"
          }`}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("cart.title")}
        className={`absolute top-0 right-0 flex h-full w-full max-w-[420px] flex-col border-l border-border bg-kraft shadow-2xl transition-transform duration-300 ease-out ${isSidebarOpen ? "translate-x-0" : "translate-x-full"
          }`}
      >
        <div className="flex items-center justify-between border-b border-border px-6 py-5">
          <h2 className="font-display text-[22px] font-normal">{t("cart.title")}</h2>
          <button
            type="button"
            onClick={closeSidebar}
            aria-label={t("nav.closeMenu", "Close")}
            className="flex h-9 w-9 cursor-pointer items-center justify-center text-ink"
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <line x1="5" y1="5" x2="19" y2="19" />
              <line x1="19" y1="5" x2="5" y2="19" />
            </svg>
          </button>
        </div>

        {items.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 px-8 text-center">
            <p className="text-[15px] text-body-muted">{t("cart.empty")}</p>
            <Link
              href={localizedPath("/coffee")}
              onClick={closeSidebar}
              className="text-[13px] tracking-[0.08em] text-orange uppercase hover:text-ink"
            >
              {t("cart.browse")}
            </Link>
          </div>
        ) : (
          <>
            <div className="flex-1 divide-y divide-border overflow-y-auto px-6">
              {items.map(({ bean, quantity, grind }) => (
                <div key={`${bean.slug}-${grind}`} className="flex items-center gap-4 py-5">
                  <div
                    className={`h-[68px] w-[56px] shrink-0 grow-0 basis-[56px] overflow-hidden rounded-lg ${bean.image ? "" : "bg-alt"
                      }`}
                    style={{ maxWidth: 56, maxHeight: 68 }}
                  >
                    {bean.image && (
                      // Explicit width/height (in addition to the Tailwind
                      // size classes above) keep this thumbnail pinned to
                      // 56x68 regardless of the source image's own
                      // dimensions — object-cover then crops to fill it.
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={bean.image}
                        alt={bean.name}
                        width={56}
                        height={68}
                        className="block h-full w-full object-cover"
                        loading="lazy"
                      />
                    )}
                  </div>
                  <div className="flex-1">
                    <div className="font-display text-[17px] leading-tight">{bean.name}</div>
                    <div className="mt-1 font-mono text-[12px] text-body-muted">
                      {bean.price}
                    </div>

                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {GRIND_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => updateGrind(bean.slug, grind, opt.value)}
                          aria-pressed={grind === opt.value}
                          className={`cursor-pointer rounded-full border px-2.5 py-[3px] text-[10px] tracking-[0.02em] uppercase transition-colors ${
                            grind === opt.value
                              ? "border-ink bg-ink text-kraft"
                              : "border-border-strong text-body-muted hover:border-ink hover:text-ink"
                          }`}
                        >
                          {t(opt.labelKey, opt.fallback)}
                        </button>
                      ))}
                    </div>

                    {/* Only rendered once there's an actual pack-size choice —
                        right now PACK_OPTIONS has a single "1 Túi 250g" entry,
                        so this is skipped and the +/- stepper below is the
                        only quantity control. */}
                    {PACK_OPTIONS.length > 1 && (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {PACK_OPTIONS.map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => updateQuantity(bean.slug, grind, opt.value)}
                            aria-pressed={quantity === opt.value}
                            className={`cursor-pointer rounded-full border px-2.5 py-[3px] text-[10px] tracking-[0.02em] uppercase transition-colors ${
                              quantity === opt.value
                                ? "border-ink bg-ink text-kraft"
                                : "border-border-strong text-body-muted hover:border-ink hover:text-ink"
                            }`}
                          >
                            {t(opt.labelKey, opt.fallback)}
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="mt-3 flex items-center gap-3">
                      <div className="flex items-center rounded-full border border-border-strong">
                        <button
                          type="button"
                          onClick={() => updateQuantity(bean.slug, grind, quantity - 1)}
                          aria-label="Decrease quantity"
                          className="w-7 cursor-pointer py-1 text-[14px] leading-none"
                        >
                          –
                        </button>
                        <span className="min-w-[18px] text-center font-mono text-[12px]">
                          {quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateQuantity(bean.slug, grind, quantity + 1)}
                          aria-label="Increase quantity"
                          className="w-7 cursor-pointer py-1 text-[14px] leading-none"
                        >
                          +
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeItem(bean.slug, grind)}
                        className="cursor-pointer font-mono text-[11px] tracking-[0.06em] text-body-muted uppercase hover:text-orange"
                      >
                        {t("cart.remove")}
                      </button>
                    </div>
                  </div>
                  <div className="font-mono text-[14px] whitespace-nowrap">
                    {formatVnd(parseVndPrice(bean.price) * quantity)}
                  </div>
                </div>
              ))}
            </div>

            <div className="border-t border-border px-6 py-6">
              <div className="mb-4 flex items-center justify-between">
                <span className="font-mono text-[13px] tracking-[0.08em] text-body-muted uppercase">
                  {t("cart.subtotal")}
                </span>
                <span className="font-mono text-[20px]">{formatVnd(subtotal)}</span>
              </div>
              <Link
                href={localizedPath("/checkout")}
                onClick={closeSidebar}
                className="flex w-full cursor-pointer items-center justify-center rounded-full bg-ink px-[26px] py-[14px] text-[13px] tracking-[0.08em] !text-white uppercase transition-colors hover:bg-orange-dark"
              >
                {t("cart.checkoutBtn")}
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
