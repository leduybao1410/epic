import Image from "next/image";
import Link from "next/link";
import { getTranslations, t } from "@/i18n/locales";
import type { Locale } from "@/i18n/types";
import { flashSaleProductUrl, type FlashSaleOffer } from "@/lib/flash-sale";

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
 * The CTA and the QR code both point at the absolute product URL on
 * epicroastery.coffee (see flashSaleProductUrl), so the banner still works
 * when it is screenshotted, printed or shown from a preview host. The QR is
 * hidden on small screens, where scanning the device you are holding is
 * pointless.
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
  const productUrl = flashSaleProductUrl(locale, offer.slug);
  const qrAlt = tt("flashSale.qrAlt", "Scan the QR code to open the product page");

  const remaining = offer.stockLeft != null
    ? tt("flashSale.remaining", "Only {count} packs left").replace("{count}", String(offer.stockLeft))
    : tt("flashSale.remainingUnknown", "Limited quantity");
  const sampleLabel = tt("flashSale.samplePack", "Sample pack {weight}").replace(
    "{weight}",
    offer.weightLabel,
  );

  return (
    <div className="bg-orange text-white" data-epic-flash-sale>
      <div className="mx-auto flex max-w-[1500px] items-center gap-4 px-5 py-2.5 md:px-14">
        <Link
          href={productUrl}
          className="flex flex-1 flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-[13px] leading-tight transition-colors hover:text-kraft"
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
              −{offer.discountPercent}%
            </span>
          </span>

          <span className="text-white/85">{remaining}</span>

          <span className="font-mono text-[11px] tracking-[0.12em] uppercase underline decoration-white/50 underline-offset-4">
            {tt("flashSale.cta", "Shop now")} →
          </span>
        </Link>

        {/* QR to the same product page — the printed/screenshot-friendly path
            for someone reading the banner on a desktop screen. */}
        <a
          href={productUrl}
          aria-label={qrAlt}
          className="hidden shrink-0 flex-col items-center rounded-lg bg-white px-1.5 py-1 text-ink shadow-sm transition-transform hover:scale-[1.03] sm:flex"
        >
          <Image
            src={`/assets/flash-sale/qr-${locale}.svg`}
            alt={qrAlt}
            width={54}
            height={54}
            unoptimized
            className="block"
          />
          <span className="mt-0.5 font-mono text-[8px] leading-none tracking-[0.02em] text-ink/70">
            epicroastery.coffee
          </span>
        </a>
      </div>
    </div>
  );
}
