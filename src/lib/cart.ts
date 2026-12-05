import type { Bean, GrindType, RoastType } from "@/lib/data";
import {
  DEFAULT_GRIND,
  DEFAULT_ROASTING,
  GRIND_LABELS_VI,
  ROASTING_LABELS_VI,
  defaultPackVariation,
  findOverRequestedPack,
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

  const productsById = new Map(catalog.map((bean) => [bean.id, bean]));
  const variationsByProductId = new Map(
    await Promise.all(
      productIds.map(async (id) => {
      const options = productsById.get(id)?.productType === "variable" ? { strict: true } : undefined;
      return [id, await getProductVariations(id, options)] as const;
    }),
    ),
  );

  // Stock is tracked per variation, not per cart line: two lines of the same
  // limited pack (different grind) still draw from the same units, so the
  // ceiling is checked across the whole cart after every line is resolved.
  const limitedPacks: {
    variationId: number;
    name: string;
    weightLabel: string;
    stockLeft: number;
    requested: number;
  }[] = [];

  const resolvedLines = lines.map((line) => {
    const bean = catalog.find((b) => b.slug === line.slug);
    if (!bean) {
      throw new InvalidCartError(`Unknown product: ${line.slug}`);
    }
    if (!bean.inStock) {
      throw new InvalidCartError(`${bean.name} is currently out of stock.`);
    }
    const quantity = Math.floor(line.quantity);
    // Ceiling is 999 1kg bags — the >=100kg/>=200kg/>=500kg wholesale tiers
    // that originally justified raising this from 99 are currently disabled
    // (see WHOLESALE_TIER_META in src/lib/products.ts), but bulk orders are
    // still entered as bag counts so the higher cap stays.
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
        // this product had variations) — open on the same pack the product
        // page does: the lightest normal bag, never a sample pack, rather
        // than trusting the parent product's own price field.
        const inStockVariations = variations.filter((v) => v.inStock);
        variation = defaultPackVariation(inStockVariations.length > 0 ? inStockVariations : variations);
      }
      if (!variation) {
        throw new InvalidCartError(`No pack size is currently available for ${line.slug}.`);
      }
      if (!variation.inStock) {
        throw new InvalidCartError(`${bean.name} (${variation.weightLabel}) is currently out of stock.`);
      }
      // Only limited packs (stock-managed variations) carry `stockLeft`.
      if (variation.stockLeft != null) {
        limitedPacks.push({
          variationId: variation.variationId,
          name: bean.name,
          weightLabel: variation.weightLabel,
          stockLeft: variation.stockLeft,
          requested: quantity,
        });
      }
    }

    const unitPrice = variation ? parseVndPrice(variation.price) : parseVndPrice(bean.price);
    const unitWeightGrams = variation ? variation.weightGrams : bean.weightGrams;
    const packLabel = variation
      ? variation.weightLabel
      : formatWeightLabel(bean.weightGrams * quantity);

    // Wholesale tier for the 1kg pack (see wholesaleTierUnitPrice in
    // data.ts): when a cart line resolves to the 1kg variation and its
    // per-bag weight is 1000g, the per-kg rate that the shop owner set as
    // product meta (`_epic_wholesale_5kg`) takes over once the line's total
    // weight reaches the tier's minKg. "Total weight" here is the bag count
    // of a 1kg line, so a customer ordering 5kg buys at the ≥5kg per-kg rate
    // — and `unitPrice` (per-kg = per-bag, since a bag is exactly 1kg)
    // drives `lineTotal` below. No target tier matched keeps the 1kg
    // variation's own base price.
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

  // Reject a cart that asks for more units of a limited pack than are left.
  // Lines are merged by variation first (see findOverRequestedPack), so
  // splitting the quantity across grinds cannot slip past the limit.
  const overRequested = findOverRequestedPack(
    limitedPacks.map((pack) => ({
      variationId: pack.variationId,
      name: pack.name,
      weightLabel: pack.weightLabel,
      quantity: pack.requested,
      stockLeft: pack.stockLeft,
    })),
  );
  if (overRequested) {
    throw new InvalidCartError(
      `${overRequested.name} (${overRequested.weightLabel}) only has ${overRequested.stockLeft} left — reduce that pack size to ${overRequested.stockLeft}.`,
    );
  }

  return resolvedLines;
}

export function cartSubtotal(lines: ResolvedCartLine[]): number {
  return lines.reduce((sum, l) => sum + l.lineTotal, 0);
}

/**
 * A cart also qualifies for free shipping once its total weight reaches
 * this many grams (10kg), regardless of subtotal — a wholesale/bulk order
 * that ViettelPost's standard parcel-size quote isn't really
 * built to price anyway (see the checkout routes' handling of a ViettelPost
 * failure on a bulk-weight order).
 */
export const FREE_SHIPPING_MIN_WEIGHT_GRAMS = 10_000;

/**
 * Whether a cart qualifies for the existing bulk-order shipping rule.
 */
export function isBulkFreeShippingEligible(
  weightGrams: number,
  weightThresholdGrams: number = FREE_SHIPPING_MIN_WEIGHT_GRAMS,
): boolean {
  return weightGrams >= weightThresholdGrams;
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
