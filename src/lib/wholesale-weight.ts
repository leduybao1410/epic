export const WHOLESALE_VAT_PERCENT = 8;
export const MIN_WHOLESALE_GRAMS = 100;
export const MAX_WHOLESALE_GRAMS = 999_000;

export function isWholesaleWeight(grams: unknown): grams is number {
  return typeof grams === "number"
    && Number.isInteger(grams)
    && grams >= MIN_WHOLESALE_GRAMS
    && grams <= MAX_WHOLESALE_GRAMS
    && grams % MIN_WHOLESALE_GRAMS === 0;
}

export function parseWholesaleWeight(value: string): number | null {
  const match = /^(\d{1,3})(?:[.,](\d))?$/.exec(value.trim());
  if (!match) return null;

  const grams = Number(match[1]) * 1000 + Number(match[2] ?? 0) * 100;
  return isWholesaleWeight(grams) ? grams : null;
}

export function wholesaleLineTotal(pricePerKg: number, grams: number): number {
  return Math.round(pricePerKg * grams / 1000);
}

export function wholesaleTotals(subtotal: number) {
  const vat = Math.round(subtotal * WHOLESALE_VAT_PERCENT / 100);
  return { subtotal, vat, total: subtotal + vat };
}
