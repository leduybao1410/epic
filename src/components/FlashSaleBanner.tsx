import { getTranslations, t } from "@/i18n/locales";
import type { Locale } from "@/i18n/types";
import { flashSaleBannerHref, type FlashSaleOffer } from "@/lib/flash-sale";
import { flashSalePromotion } from "@/lib/promotion";
import { PromotionLink, PromotionSurface } from "@/components/PromotionTracking";

/**
 * Slim, full-width flash-sale strip above the homepage hero.
 *
 * Everything it says comes from WooCommerce (see resolveFlashSaleOffer in
 * src/lib/flash-sale.ts): the pack, the sale price, the crossed-out regular
 * price and how many promoted packs are left. It is rendered only while that
 * offer exists, so it disappears on its own when the promoted stock sells out
 * (the EPIC Flash Sale plugin clears the sale price at that point) or when the
 * price is edited by hand — nothing on this page needs updating to end it.
 *
 * The link is the absolute product URL on epicroastery.coffee (see
 * flashSaleBannerHref), so the banner still points at the real shop when it
 * is shown from a preview host — and it carries the promoted pack
 * (`?package-size=12g`), so the landing page opens on the sample the banner
 * prices rather than the product's default 250g bag.
 *
 * Server component on purpose: no countdown, no dismissal state, no client
 * JavaScript for a single line of promotional copy.
 */
export function FlashSaleBanner({
  offer,
  productName,
  locale,
}: {
  offer: FlashSaleOffer;
  /** Localized product name (see localizedProductCopy in src/lib/product-copy.ts). */
  productName: string;
  locale: Locale;
}) {
  const dict = getTranslations(locale);
  const tt = (key: string, fallback?: string) => t(dict, key, fallback);

  const remaining = offer.stockLeft != null
    ? tt("flashSale.remaining", "Only {count} packs left").replace("{count}", String(offer.stockLeft))
    : tt("flashSale.remainingUnknown", "Limited quantity");
  const sampleLabel = tt("flashSale.samplePack", "Sample pack {weight}").replace(
    "{weight}",
    offer.weightLabel,
  );
  const promotion = flashSalePromotion(offer, "home_top_strip");

  return (
    <PromotionSurface
      promotion={promotion}
      className="bg-orange text-white"
      data-epic-flash-sale
    >
      <PromotionLink
        promotion={promotion}
        href={flashSaleBannerHref(locale, offer)}
        className="mx-auto flex max-w-[1500px] flex-wrap items-center justify-center gap-x-4 gap-y-1.5 px-5 py-2.5 text-[13px] leading-tight transition-colors hover:text-kraft md:px-14"
      >
        <span className="inline-flex items-center gap-2.5">
          <span className="rounded-full bg-white/20 px-2.5 py-1 font-mono text-[10px] tracking-[0.18em] uppercase">
            {tt("flashSale.eyebrow", "Flash sale")}
          </span>
          <span className="font-display text-[16px] font-medium">
            {productName}
            <span className="text-white/80"> · {sampleLabel}</span>
          </span>
        </span>

        <span className="inline-flex items-center gap-2 font-mono tabular-nums">
          <span className="text-[17px] font-semibold">{offer.salePrice}</span>
          <s className="text-[13px] text-white/70 decoration-white/70" aria-label={tt("flashSale.originalPrice", "Regular price {price}").replace("{price}", offer.regularPrice)}>
            {offer.regularPrice}
          </s>
          <span className="rounded-full bg-ink px-2 py-0.5 text-[10px] tracking-[0.06em]">
            {`−${offer.discountPercent}%`}
          </span>
        </span>

        <span className="text-white/85">{remaining}</span>

        <span className="font-mono text-[11px] tracking-[0.12em] uppercase underline decoration-white/50 underline-offset-4">
          {tt("flashSale.cta", "Shop now")} →
        </span>
      </PromotionLink>
    </PromotionSurface>
  );
}
