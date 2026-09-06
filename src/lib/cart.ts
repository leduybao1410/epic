import type { Bean, GrindType, RoastType } from "@/lib/data";
import {
  DEFAULT_GRIND,
  DEFAULT_ROASTING,
  GRIND_LABELS_VI,
  ROASTING_LABELS_VI,
  isGrindType,
  isRoastType,
  wholesaleTierUnitPrice,
} from "@/lib/data";
import { getProductVariations, getProducts } from "@/lib/products";
import { parseVndPrice } from "@/lib/currency";

/**
 * What the client sends: slug + quantity, never price/weight — plus an
 * optional grind preference and, once a product has real WooCommerce
 * variations (see PackVariation in src/lib/data.ts), which variation was
 * picked. `grind` is validated against the known set below and defaulted
 * if missing/invalid (e.g. an older cached cart from before this field
 * existed, or a tampered value), never trusted as-is; it also never
 * affects price. `variationId` is resolved and re-verified against
 * WooCommerce below — never trusted for price/weight either.
 */
export type CartLine = {
  slug: string;
  quantity: number;
  grind?: string;
  roasting?: string;
  variationId?: number;
};

export type ResolvedCartLine = {
  bean: Bean;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  /** This line's per-bag weight in grams — a variation's own weight if one was resolved, otherwise the bean's default. Multiply by `quantity` for the line's total shipping weight. */
  unitWeightGrams: number;
  grind: GrindType;
  /** Vietnamese label for the WooCommerce order line-item note — see the checkout API routes. */
  grindLabel: string;
  roasting: RoastType;
  /** Vietnamese label for the WooCommerce order line-item note — see the checkout API routes. */
  roastingLabel: string;
  /** Pack-size label for the WooCommerce order line-item note, e.g. "500g" — a real variation's own label when one was resolved, otherwise derived from the quantity-multiplier total (see formatWeightLabel). */
  packLabel: string;
  /** Set only when this line resolved to a real WooCommerce variation — pass through as `variation_id` on the order line item (see the checkout API routes). */
  variationId?: number;
};

export class InvalidCartError extends Error {}

/**
 * Resolves client-supplied cart lines against the server's own live product
 * catalog (WooCommerce — never a cached or hardcoded copy). Prices and
 * weights always come from here, never from the client — this is what the
 * fee and checkout endpoints use so a tampered client-side total, or a
 * price that changed in WooCommerce after the customer added the item to
 * their bag, can't affect the COD amount collected by the shipper. Also
 * rejects anything currently out of stock.
 *
 * Variation resolution, per line:
 *  - `variationId` given → fetched fresh from WooCommerce and matched
 *    against that exact product; rejected if it doesn't belong to the
 *    product, or is out of stock, even if the bean itself is in stock.
 *  - No `variationId`, but the product turns out to have real variations
 *    (e.g. an old cached cart line from before it was converted, or a
 *    client bug) → falls back to the cheapest in-stock variation rather
 *    than silently pricing off the parent product's own (often stale, for
 *    a Variable product) price field.
 *  - No `variationId` and the product has no variations at all → old
 *    quantity-multiplier behavior (bean.price × quantity), unchanged.
 */
export async function resolveCartLines(lines: CartLine[]): Promise<ResolvedCartLine[]> {
  if (!Array.isArray(lines) || lines.length === 0) {
    throw new InvalidCartError("Cart is empty.");
  }

  const catalog = await getProducts();

  // Variations are fetched once per distinct product referenced in the
  // cart (not once per line) — a cart with two grinds of the same bean
  // shouldn't cost two WooCommerce round trips.
  const productIds = Array.from(new Set(lines.map((line) => {
    const bean = catalog.find((b) => b.slug === line.slug);
    return bean?.id;
  }).filter((id): id is number => id !== undefined)));

  const variationsByProductId = new Map(
    await Promise.all(
      productIds.map(async (id) => [id, await getProductVariations(id)] as const),
    ),
  );

  return lines.map((line) => {
    const bean = catalog.find((b) => b.slug === line.slug);
    if (!bean) {
      throw new InvalidCartError(`Unknown product: ${line.slug}`);
    }
    if (!bean.inStock) {
      throw new InvalidCartError(`${bean.name} is currently out of stock.`);
    }
    const quantity = Math.floor(line.quantity);
    // Raised from 99 to 999 to allow the >=100kg/>=200kg/>=500kg wholesale
    // tiers (a bulk order is this many 1kg bags) — see WHOLESALE_TIER_META
    // in src/lib/products.ts.
    if (!Number.isFinite(quantity) || quantity < 1 || quantity > 999) {
      throw new InvalidCartError(`Invalid quantity for ${line.slug}`);
    }
    const grind: GrindType = isGrindType(line.grind) ? line.grind : DEFAULT_GRIND;
    const roasting: RoastType = isRoastType(line.roasting) ? line.roasting : DEFAULT_ROASTING;

    const variations = variationsByProductId.get(bean.id) ?? [];
    let variation = null as (typeof variations)[number] | null;
    if (variations.length > 0) {
      if (line.variationId !== undefined) {
        variation = variations.find((v) => v.variationId === line.variationId) ?? null;
        if (!variation) {
          throw new InvalidCartError(`Invalid pack size for ${line.slug}`);
        }
      } else {
        // No variation chosen (stale client, or a cart line saved before
        // this product had variations) — default to the cheapest in-stock
        // size rather than trusting the parent product's own price field.
        const inStockVariations = variations.filter((v) => v.inStock);
        variation = (inStockVariations.length > 0 ? inStockVariations : variations)
          .slice()
          .sort((a, b) => parseVndPrice(a.price) - parseVndPrice(b.price))[0];
      }
      if (!variation.inStock) {
        throw new InvalidCartError(`${bean.name} (${variation.weightLabel}) is currently out of stock.`);
      }
    }

    const unitPrice = variation ? parseVndPrice(variation.price) : parseVndPrice(bean.price);
    const unitWeightGrams = variation ? variation.weightGrams : bean.weightGrams;
    const packLabel = variation
      ? variation.weightLabel
      : formatWeightLabel(bean.weightGrams * quantity);

    // Wholesale tier for the 1kg pack (see wholesaleTierUnitPrice in
    // data.ts): when a cart line resolves to the 1kg variation and its
    // per-bag weight is 1000g, the per-kg rates that the shop owner set as
    // product meta (`_epic_wholesale_5kg` / `_epic_wholesale_10kg`) take
    // over once the line's total weight reaches a tier's minKg. "Total
    // weight" here is the bag count of a 1kg line, so a customer ordering 5
    // or 10 kg buys at the corresponding per-kg rate — and `unitPrice`
    // (per-kg = per-bag, since a bag is exactly 1kg) drives `lineTotal`
    // below. No target tier matched keeps the 1kg variation's own base price.
    const effectiveUnitPrice = wholesaleTierUnitPrice(bean, unitWeightGrams, quantity) ?? unitPrice;

    return {
      bean,
      quantity,
      unitPrice: effectiveUnitPrice,
      lineTotal: effectiveUnitPrice * quantity,
      unitWeightGrams,
      grind,
      grindLabel: GRIND_LABELS_VI[grind],
      roasting,
      roastingLabel: ROASTING_LABELS_VI[roasting],
      packLabel,
      variationId: variation?.variationId,
    };
  });
}

export function cartSubtotal(lines: ResolvedCartLine[]): number {
  return lines.reduce((sum, l) => sum + l.lineTotal, 0);
}

/**
 * Fallback only, used when the live, admin-editable threshold can't be read
 * (see `getFreeShippingMinSubtotal()` in `lib/woocommerce.ts` — backed by
 * WooCommerce → Settings → GHN Shipping → "Free shipping minimum order
 * amount", so an admin can change 500,000 to 300,000 without a deploy).
 * Callers should always pass the live value through to
 * `isFreeShippingEligible()` below; this constant is only its default.
 */
export const DEFAULT_FREE_SHIPPING_MIN_SUBTOTAL = 500_000;

/**
 * A cart also qualifies for free shipping once its total weight reaches
 * this many grams (10kg), regardless of subtotal — a wholesale/bulk order
 * (mirrors the >=10kg wholesale pricing tier — see WHOLESALE_TIER_META in
 * src/lib/products.ts) that GHN's standard parcel-size quote isn't really
 * built to price anyway (see the checkout routes' handling of a GHN
 * failure on a bulk-weight order). Unlike DEFAULT_FREE_SHIPPING_MIN_SUBTOTAL
 * this isn't currently admin-editable in wp-admin — it's a fixed rule.
 */
export const FREE_SHIPPING_MIN_WEIGHT_GRAMS = 10_000;

/**
 * Whether a cart qualifies for free shipping — either its subtotal meets
 * `subtotalThreshold`, or its total weight meets `weightThresholdGrams`
 * (a bulk/wholesale order).
 */
export function isFreeShippingEligible(
  subtotal: number,
  weightGrams: number,
  subtotalThreshold: number = DEFAULT_FREE_SHIPPING_MIN_SUBTOTAL,
  weightThresholdGrams: number = FREE_SHIPPING_MIN_WEIGHT_GRAMS,
): boolean {
  return subtotal >= subtotalThreshold || weightGrams >= weightThresholdGrams;
}

export function cartWeightGrams(lines: ResolvedCartLine[]): number {
  return lines.reduce((sum, l) => sum + l.unitWeightGrams * l.quantity, 0);
}

/**
 * Pack weight for a single cart line as a human label, e.g. "250g" or
 * "1kg" — grams under 1000 render as-is, 1000+ switches to kg (trimmed of
 * a trailing ".0"). Used for the quantity-multiplier fallback's "Trọng
 * lượng" order line-item meta (see `packLabel` above and the checkout API
 * routes) — a real WooCommerce variation uses its own `weightLabel`
 * instead, unchanged from what the shopper actually picked. Also used by
 * the checkout page's order-summary pill for a still-simple product.
 */
export function formatWeightLabel(grams: number): string {
  if (!Number.isFinite(grams) || grams <= 0) return "";
  if (grams < 1000) return `${grams}g`;
  const kg = grams / 1000;
  return `${kg % 1 === 0 ? kg : kg.toFixed(2).replace(/0+$/, "").replace(/\.$/, "")}kg`;
}
