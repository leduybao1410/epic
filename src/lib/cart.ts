import type { Bean, GrindType } from "@/lib/data";
import { DEFAULT_GRIND, GRIND_LABELS_VI, isGrindType } from "@/lib/data";
import { getProducts } from "@/lib/products";
import { parseVndPrice } from "@/lib/currency";

/**
 * What the client sends: slug + quantity, never price/weight — plus an
 * optional grind preference. `grind` is validated against the known set
 * below and defaulted if missing/invalid (e.g. an older cached cart from
 * before this field existed, or a tampered value), never trusted as-is;
 * it also never affects price.
 */
export type CartLine = {
  slug: string;
  quantity: number;
  grind?: string;
};

export type ResolvedCartLine = {
  bean: Bean;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  grind: GrindType;
  /** Vietnamese label for the WooCommerce order line-item note — see the checkout API routes. */
  grindLabel: string;
};

export class InvalidCartError extends Error {}

/**
 * Resolves client-supplied {slug, quantity} pairs against the server's own
 * live product catalog (WooCommerce, via getProducts() — never a cached or
 * hardcoded copy). Prices and weights always come from here, never from the
 * client — this is what the fee and checkout endpoints use so a tampered
 * client-side total, or a price that changed in WooCommerce after the
 * customer added the item to their bag, can't affect the COD amount
 * collected by the shipper. Also rejects anything currently out of stock.
 */
export async function resolveCartLines(lines: CartLine[]): Promise<ResolvedCartLine[]> {
  if (!Array.isArray(lines) || lines.length === 0) {
    throw new InvalidCartError("Cart is empty.");
  }

  const catalog = await getProducts();

  return lines.map((line) => {
    const bean = catalog.find((b) => b.slug === line.slug);
    if (!bean) {
      throw new InvalidCartError(`Unknown product: ${line.slug}`);
    }
    if (!bean.inStock) {
      throw new InvalidCartError(`${bean.name} is currently out of stock.`);
    }
    const quantity = Math.floor(line.quantity);
    if (!Number.isFinite(quantity) || quantity < 1 || quantity > 99) {
      throw new InvalidCartError(`Invalid quantity for ${line.slug}`);
    }
    const unitPrice = parseVndPrice(bean.price);
    const grind: GrindType = isGrindType(line.grind) ? line.grind : DEFAULT_GRIND;
    return {
      bean,
      quantity,
      unitPrice,
      lineTotal: unitPrice * quantity,
      grind,
      grindLabel: GRIND_LABELS_VI[grind],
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

/** Whether a cart subtotal qualifies for free shipping at the given threshold. */
export function isFreeShippingEligible(
  subtotal: number,
  threshold: number = DEFAULT_FREE_SHIPPING_MIN_SUBTOTAL,
): boolean {
  return subtotal >= threshold;
}

export function cartWeightGrams(lines: ResolvedCartLine[]): number {
  return lines.reduce((sum, l) => sum + l.bean.weightGrams * l.quantity, 0);
}
