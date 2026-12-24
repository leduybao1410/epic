import { hasCoffeePreparationOptions } from "@/lib/product-preparation";
import type { CartItem } from "@/components/CartContext";
import type { GrindType, RoastType } from "@/lib/data";
import { parseVndPrice } from "@/lib/currency";

/**
 * Client-side snapshot of a just-placed order, stashed in sessionStorage so
 * the /checkout/success page can render a rich, personalized confirmation
 * without another server round-trip. Pure display data — prices here are
 * derived from the cart's cached product info and are NEVER trusted for
 * money; the WooCommerce order (created server-side at checkout) is the
 * order of record. If storage is unavailable/lost, the success page falls
 * back to the URL query params and renders the simple view.
 *
 * Two records exist, both keyed by different ids:
 *  - a "snapshot" keyed by the SePay orderId, saved when checkout redirects
 *    to the QR waiting page (orderNumber isn't known yet then — the
 *    WooCommerce order only exists after the payment webhook confirms), and
 *  - a "receipt" keyed by the WooCommerce order number, saved by the COD
 *    flow immediately and by the SePay flow once payment confirms, which is
 *    what the success page reads.
 */

export type OrderReceiptItem = {
  /** Stable catalog identity used for analytics, independent of translated name. */
  productSlug: string;
  variationId?: number;
  name: string;
  image: string | null;
  /** Grind value (e.g. "phin") — the success page localizes the label via productDetail.grind.*. */
  grind?: GrindType;
  /** Roasting profile (e.g. "phin") — the success page localizes the label via productDetail.roasting.*. */
  roasting?: RoastType;
  /** Pack-size label, e.g. "500g" or "1kg" (a real variation's own label, or the derived total weight). */
  packLabel: string;
  quantity: number;
  /** Display unit price in VND — not authoritative. */
  unitPrice: number;
  /** Display line total in VND — not authoritative. */
  lineTotal: number;
};

export type OrderReceiptAddress = {
  street: string;
  ward: string;
  district: string;
  province: string;
};

export type OrderReceipt = {
  orderNumber: string;
  trackingCode: string | null;
  eta: string | null;
  subtotal: number;
  shippingFee: number;
  vatRate?: number;
  vatBase?: number;
  vatAmount?: number;
  discountAmount: number;
  total: number;
  couponCodes: string[];
  paymentMethod: "cod" | "sepay";
  customer: { name: string; phone: string; email?: string };
  address: OrderReceiptAddress;
  items: OrderReceiptItem[];
  /** Optional customer delivery note — display-only copy of the order's `customer_note`. */
  shippingNote?: string;
  warning?: boolean;
};

/** Everything known about a SePay checkout before the order number exists — saved keyed by orderId, merged into a receipt on the success page. */
export type OrderSnapshot = {
  customer: { name: string; phone: string; email?: string };
  address: OrderReceiptAddress;
  items: OrderReceiptItem[];
  /** Optional customer delivery note, carried through to the final receipt. */
  shippingNote?: string;
};

const RECEIPT_PREFIX = "epic.order.receipt.";
const SNAPSHOT_PREFIX = "epic.order.snapshot.";

function formatPackWeight(grams: number): string {
  if (!Number.isFinite(grams) || grams <= 0) return "";
  if (grams < 1000) return `${grams}g`;
  const kg = grams / 1000;
  return `${kg % 1 === 0 ? kg : kg.toFixed(2).replace(/0+$/, "").replace(/\.$/, "")}kg`;
}

/** Maps live cart lines into receipt display lines (client-side, display-only pricing). */
export function buildReceiptItems(items: CartItem[]): OrderReceiptItem[] {
  return items.map((i) => {
    const unitPrice = parseVndPrice(i.variation?.price ?? i.bean.price);
    return {
      productSlug: i.bean.slug,
      variationId: i.variation?.variationId,
      name: i.bean.name,
      image: i.bean.image,
      grind: hasCoffeePreparationOptions(i.bean) ? i.grind : undefined,
      roasting: hasCoffeePreparationOptions(i.bean) ? i.roasting : undefined,
      packLabel: i.variation?.weightLabel ?? formatPackWeight(i.bean.weightGrams * i.quantity),
      quantity: i.quantity,
      unitPrice,
      lineTotal: unitPrice * i.quantity,
    };
  });
}

export function saveOrderReceipt(receipt: OrderReceipt): void {
  if (typeof window === "undefined" || !receipt.orderNumber) return;
  try {
    window.sessionStorage.setItem(
      `${RECEIPT_PREFIX}${receipt.orderNumber}`,
      JSON.stringify(receipt),
    );
  } catch {
    // Storage full/unavailable — the success page falls back to URL params.
  }
}

/** Reads the receipt for an order number, only trusting one that matches it. */
export function loadOrderReceipt(orderNumber: string): OrderReceipt | null {
  if (typeof window === "undefined" || !orderNumber) return null;
  try {
    const raw = window.sessionStorage.getItem(`${RECEIPT_PREFIX}${orderNumber}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as OrderReceipt;
    if (parsed.orderNumber !== orderNumber) return null;
    if (!Array.isArray(parsed.items) || parsed.items.length === 0) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveOrderSnapshot(orderId: string, snapshot: OrderSnapshot): void {
  if (typeof window === "undefined" || !orderId) return;
  try {
    window.sessionStorage.setItem(`${SNAPSHOT_PREFIX}${orderId}`, JSON.stringify(snapshot));
  } catch {
    // Storage full/unavailable — the SePay success redirect just won't have
    // the customer's contact/address, and the simple view still renders.
  }
}

export function loadOrderSnapshot(orderId: string): OrderSnapshot | null {
  if (typeof window === "undefined" || !orderId) return null;
  try {
    const raw = window.sessionStorage.getItem(`${SNAPSHOT_PREFIX}${orderId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as OrderSnapshot;
    if (!parsed?.customer || !parsed?.address) return null;
    return parsed;
  } catch {
    return null;
  }
}
