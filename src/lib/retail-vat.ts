export type InvoiceDetails = { company: string; taxId: string; address: string; email: string };

/** Vietnam-local start of the standard 10% retail VAT rate. */
export const RETAIL_VAT_CUTOFF_ISO = "2027-01-01T00:00:00+07:00";
export const RETAIL_VAT_CUTOFF_AT = Date.parse(RETAIL_VAT_CUTOFF_ISO);
/** Keep the old export name available for callers that read the policy boundary. */
export const RETAIL_VAT_CUTOFF_AT_MS = RETAIL_VAT_CUTOFF_AT;
export const RETAIL_VAT_RATE_BEFORE_CUTOFF = 8;
export const RETAIL_VAT_RATE_FROM_CUTOFF = 10;
/** Legacy orders/fees always used 8%. */
export const LEGACY_RETAIL_VAT_RATE = 8;

export type RetailVatRate = 8 | 10;

/**
 * Single source of truth for which retail VAT rate applies at a point in time.
 * 8% through 2026-12-31 23:59:59.999 Vietnam time; 10% from
 * 2027-01-01T00:00:00+07:00 exactly.
 */
export function resolveRetailVatRate(now: number | Date = Date.now()): RetailVatRate {
  const timestamp = now instanceof Date ? now.getTime() : now;
  return timestamp < RETAIL_VAT_CUTOFF_AT
    ? RETAIL_VAT_RATE_BEFORE_CUTOFF
    : RETAIL_VAT_RATE_FROM_CUTOFF;
}

/** True once an 8% quote is no longer valid for a new/unpaid checkout. */
export function isRetailVatRateExpired(
  quotedRate: number | null | undefined,
  now: number | Date = Date.now(),
): boolean {
  const rate = quotedRate ?? LEGACY_RETAIL_VAT_RATE;
  return rate < resolveRetailVatRate(now);
}

/**
 * Authoritative retail VAT calculation. VAT is charged on discounted goods
 * only (never shipping), rounded to whole VND. `calculatedRate` is exposed for
 * internal callers that persist the rate alongside the frozen quote.
 */
export function resolveRetailVat(
  subtotal: number,
  discount: number,
  shipping: number,
  now: number | Date = Date.now(),
) {
  const vatRate = resolveRetailVatRate(now);
  const vatBase = Math.max(0, Math.round(subtotal - discount));
  const vatAmount = Math.round((vatBase * vatRate) / 100);
  return { vatRate, vatBase, vatAmount, total: vatBase + vatAmount + shipping };
}

/** Backwards-compatible shape for existing callers/tests (still uses the single resolver). */
export function calculateRetailVat(
  subtotal: number,
  discount: number,
  shipping: number,
  now: number | Date = Date.now(),
) {
  const { vatBase, vatAmount, total } = resolveRetailVat(subtotal, discount, shipping, now);
  return { vatBase, vatAmount, total };
}

/** Stable WooCommerce fee name for the actual applied rate. */
export function vatFeeName(rate: number): string {
  return `VAT (${normalizeRetailVatRate(rate)}%)`;
}

/** Parse a rate persisted on a legacy/new order or pending quote, defaulting to 8%. */
export function normalizeRetailVatRate(value: unknown): number {
  if (value === 8 || value === 10) return value;
  if (typeof value === "string") {
    const parsed = Number(value.trim().replace(/%$/, ""));
    if (parsed === 8 || parsed === 10) return parsed;
  }
  if (typeof value === "number" && Number.isFinite(value) && value > 0) return value;
  return LEGACY_RETAIL_VAT_RATE;
}

/** Read the rate from a Woo fee name such as "VAT (8%)" / "VAT (10%)". */
export function parseVatFeeName(name: string): number | null {
  const match = /^VAT\s*\((\d+(?:\.\d+)?)%\)$/.exec(name.trim());
  if (!match) return null;
  const rate = Number(match[1]);
  return Number.isFinite(rate) && rate > 0 ? rate : null;
}

/**
 * Rate frozen on a SePay pending/completed record. Records written before the
 * rate field existed but that carry VAT amounts were the legacy 8% flow;
 * pre-VAT records (no VAT fields at all) return null and keep their old math.
 */
export function pendingOrderVatRate(order: {
  vatRate?: number;
  vatBase?: number;
  vatAmount?: number;
}): number | null {
  if (order.vatRate !== undefined && order.vatRate !== null) {
    return normalizeRetailVatRate(order.vatRate);
  }
  if (order.vatBase !== undefined || order.vatAmount !== undefined) {
    return LEGACY_RETAIL_VAT_RATE;
  }
  return null;
}

export function parseInvoiceDetails(requested: unknown, input: unknown): InvoiceDetails | undefined {
  if (requested !== true) return undefined;
  const obj = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const clean = (key: string) => typeof obj[key] === "string" ? (obj[key] as string).trim().slice(0, 500) : "";
  const result = { company: clean('company'), taxId: clean('taxId'), address: clean('address'), email: clean('email') };
  if (!result.company || !result.taxId || !result.address || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result.email)) throw new Error('Invalid invoice details');
  return result;
}

export function invoiceMetadata(invoice?: InvoiceDetails) {
  return invoice ? [
    { key: 'Tên doanh nghiệp xuất hóa đơn', value: invoice.company },
    { key: 'Mã số thuế', value: invoice.taxId },
    { key: 'Địa chỉ xuất hóa đơn', value: invoice.address },
    { key: 'Email nhận hóa đơn', value: invoice.email },
  ] : [];
}
