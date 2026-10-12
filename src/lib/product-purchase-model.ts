export type PurchaseVariation = {
  inStock: boolean;
  price: string | number;
  weightGrams: number;
} | null;

export function resolveProductType(
  productType: "simple" | "variable" | undefined,
  variationCount: number,
): "simple" | "variable" | "unknown" {
  if (productType) return productType;
  return variationCount > 0 ? "variable" : "unknown";
}

export function formatWeight(grams: number): string {
  if (!Number.isFinite(grams) || grams <= 0) return "";
  if (grams < 1000) return `${grams}g`;
  const kg = grams / 1000;
  return `${kg % 1 === 0 ? kg : kg.toFixed(2).replace(/0+$/, "").replace(/\.$/, "")}kg`;
}

export function getPurchaseSummary({
  beanInStock,
  hasVariations,
  variation,
  baseUnitPrice,
  baseWeightGrams,
  simplePackSize,
  quantity,
  wholesaleUnitPrice,
}: {
  beanInStock: boolean;
  hasVariations: boolean;
  variation: PurchaseVariation;
  baseUnitPrice: number;
  baseWeightGrams: number;
  simplePackSize: number;
  quantity: number;
  wholesaleUnitPrice: number | null;
}) {
  const unitPrice = hasVariations && variation
    ? wholesaleUnitPrice ?? Number(variation.price.toString().replace(/[^\d]/g, ""))
    : baseUnitPrice * simplePackSize;
  const weightGrams = hasVariations && variation
    ? variation.weightGrams
    : baseWeightGrams * simplePackSize;

  return {
    canAdd: beanInStock && (!hasVariations || (variation?.inStock ?? false)),
    unitPrice,
    weightGrams,
    total: unitPrice * Math.min(999, Math.max(1, Math.round(quantity))),
  };
}
