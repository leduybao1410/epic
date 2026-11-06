import { PACK_SIZE_PARAM, type PackVariation } from "@/lib/data";
import { parseVndPrice } from "@/lib/currency";

/**
 * The homepage flash-sale banner, driven entirely by what WooCommerce
 * currently has on sale — there is no separate campaign date range or local
 * copy of the promotion to keep in sync.
 *
 * The promotion is "the first N sample packs at the sale price, then back to
 * the regular price". WooCommerce holds both halves of that: `sale_price` on
 * the variation (what the shopper pays) and `regular_price` (what it returns
 * to). The EPIC Flash Sale plugin clears the sale price once the promoted
 * stock runs out, so this resolver simply stops finding an offer at that
 * moment — which is exactly when the banner should disappear.
 */
export const FLASH_SALE_SLUG = "kenya-kiambu-kiratina";

/** Which pack of that product carries the promotion (the 12g sample). */
export const FLASH_SALE_WEIGHT_GRAMS = 12;

/**
 * Public storefront origin for the banner's CTA and QR code. The live host is
 * the non-www domain (www 301s here), and an absolute URL means scanning the
 * code lands on the real shop even when the banner is seen on another host
 * (preview deployment) or as a screenshot.
 */
export const SITE_ORIGIN = "https://epicroastery.coffee";

/** Absolute product-detail URL for one locale — what the CTA links to and
 *  the QR code encodes. */
export function flashSaleProductUrl(locale: string, slug: string = FLASH_SALE_SLUG): string {
  return `${SITE_ORIGIN}/${locale}/coffee/${slug}`;
}

/**
 * Query string that makes a product link open on the promoted pack, e.g.
 * `package-size=12g` (see PACK_SIZE_PARAM / packVariationFromSizeParam in
 * src/lib/data.ts). The flash-sale CTA (banner strip and popup) uses it so
 * the product page lands on the 12g sample the copy advertises instead of
 * its default 250g bag.
 */
export function flashSalePackSizeQuery(offer: Pick<FlashSaleOffer, "weightLabel">): string {
  return `${PACK_SIZE_PARAM}=${encodeURIComponent(offer.weightLabel)}`;
}

/** The banner strip's CTA: the absolute product URL on the live shop, plus
 *  the promoted pack, so scanning/copying or clicking it always lands on the
 *  pack the banner prices (12g) — see flashSalePackSizeQuery above. */
export function flashSaleBannerHref(locale: string, offer: FlashSaleOffer): string {
  return `${flashSaleProductUrl(locale, offer.slug)}?${flashSalePackSizeQuery(offer)}`;
}

export type FlashSaleOffer = {
  slug: string;
  variationId: number;
  /** e.g. "12g" */
  weightLabel: string;
  /** Formatted promotional price, e.g. "15.000₫". */
  salePrice: string;
  salePriceVnd: number;
  /** Formatted original price, e.g. "50.000₫". */
  regularPrice: string;
  regularPriceVnd: number;
  /** Whole-percent saving, e.g. 70. */
  discountPercent: number;
  /** Units left in the promotion; null when WooCommerce isn't tracking stock. */
  stockLeft: number | null;
};

/** The subset of a live Bean this resolver needs (keeps it testable without
 *  building a whole catalog record). */
export type FlashSaleProduct = {
  slug: string;
  variations: PackVariation[];
};

/**
 * The current offer for this product, or null when there is nothing to
 * advertise: wrong product, no matching sample pack, pack out of stock, or
 * no sale price any more (sold out, or the sale was removed by hand).
 */
export function resolveFlashSaleOffer(
  product: FlashSaleProduct | null | undefined,
  weightGrams: number = FLASH_SALE_WEIGHT_GRAMS,
): FlashSaleOffer | null {
  if (!product || product.slug !== FLASH_SALE_SLUG) return null;

  const variation = product.variations.find(
    (v) =>
      v.weightGrams === weightGrams &&
      v.inStock &&
      typeof v.regularPriceVnd === "number" &&
      v.regularPriceVnd > 0,
  );
  if (!variation || !variation.regularPrice) return null;

  const salePriceVnd = parseVndPrice(variation.price);
  const regularPriceVnd = variation.regularPriceVnd!;
  if (!Number.isFinite(salePriceVnd) || salePriceVnd <= 0 || regularPriceVnd <= salePriceVnd) {
    return null;
  }

  return {
    slug: product.slug,
    variationId: variation.variationId,
    weightLabel: variation.weightLabel,
    salePrice: variation.price,
    salePriceVnd,
    regularPrice: variation.regularPrice,
    regularPriceVnd,
    discountPercent: Math.round((1 - salePriceVnd / regularPriceVnd) * 100),
    stockLeft: typeof variation.stockLeft === "number" ? variation.stockLeft : null,
  };
}
