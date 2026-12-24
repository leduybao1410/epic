import { describe, expect, it } from 'vitest';
import { calculateRetailVat, parseInvoiceDetails } from '../retail-vat';

describe('retail VAT', () => {
  it('taxes discounted goods, never shipping, rounded to VND', () => {
    expect(calculateRetailVat(500000, 50000, 30000)).toEqual({ vatBase: 450000, vatAmount: 36000, total: 516000 });
    expect(calculateRetailVat(101, 0, 5).vatAmount).toBe(8);
    expect(calculateRetailVat(100, 200, 10).total).toBe(10);
  });
  it('validates requested invoice details and preserves tax ID', () => {
    expect(parseInvoiceDetails(false, null)).toBeUndefined();
    expect(() => parseInvoiceDetails(true, {})).toThrow();
    expect(parseInvoiceDetails(true, { company: ' Company ', taxId: '0123456789', address: 'Address', email: 'a@example.com' })?.taxId).toBe('0123456789');
  });
});
