import type { Bean } from "@/lib/data";
import { getProducts } from "@/lib/products";
import { parseVndPrice } from "@/lib/currency";

/** What the client sends: just slug + quantity, never price/weight. */
export type CartLine = {
  slug: string;
  quantity: number;
};

export type ResolvedCartLine = {
  bean: Bean;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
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
    return {
      bean,
      quantity,
      unitPrice,
      lineTotal: unitPrice * quantity,
    };
  });
}

export function cartSubtotal(lines: ResolvedCartLine[]): number {
  return lines.reduce((sum, l) => sum + l.lineTotal, 0);
}

export function cartWeightGrams(lines: ResolvedCartLine[]): number {
  return lines.reduce((sum, l) => sum + l.bean.weightGrams * l.quantity, 0);
}
