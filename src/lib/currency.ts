/**
 * Prices in `src/lib/data.ts` are stored as pre-formatted Vietnamese-dong
 * strings, e.g. "95.000₫" (dot as thousands separator, ₫ suffix). ViettelPost
 * and WooCommerce both need plain numeric VND amounts, so this module is the
 * single place that converts between the two.
 */

/** "95.000₫" -> 95000. Returns 0 for anything unparseable. */
export function parseVndPrice(price: string): number {
  const digitsOnly = price.replace(/[^\d]/g, "");
  if (!digitsOnly) return 0;
  const value = Number.parseInt(digitsOnly, 10);
  return Number.isFinite(value) ? value : 0;
}

/** 95000 -> "95.000₫" */
export function formatVnd(amount: number): string {
  const rounded = Math.round(amount);
  const withSeparators = rounded.toLocaleString("vi-VN");
  return `${withSeparators}₫`;
}
