export type InvoiceDetails = { company: string; taxId: string; address: string; email: string };

export function calculateRetailVat(subtotal: number, discount: number, shipping: number) {
  const vatBase = Math.max(0, subtotal - discount);
  const vatAmount = Math.round(vatBase * 0.08);
  return { vatBase, vatAmount, total: vatBase + vatAmount + shipping };
}

export function parseInvoiceDetails(requested: unknown, input: unknown): InvoiceDetails | undefined {
  if (requested !== true) return undefined;
  const obj = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const clean = (key: string) => typeof obj[key] === 'string' ? (obj[key] as string).trim().slice(0, 500) : '';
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
