import type { CartItem } from "@/components/CartContext";
import type { Bean, GrindType, PackVariation, RoastType } from "@/lib/data";
import { parseVndPrice } from "@/lib/currency";

/**
 * GA4 (Google Analytics 4) event helpers.
 *
 * Loader + pageview handling live in src/components/GoogleAnalytics.tsx (the
 * gtag.js snippet is only injected when NEXT_PUBLIC_GA_MEASUREMENT_ID is
 * set, mirroring the Turnstile fail-closed pattern). This module is the
 * typed client-side API the rest of the app calls to fire e-commerce and
 * engagement events. All helpers are no-ops on the server and when the
 * snippet hasn't loaded, so they're safe to call unconditionally.
 *
 * Every price is a raw number in VND (see src/lib/currency.ts) with
 * currency: "VND", per the GA4 e-commerce recommendation schema.
 */

const configuredMeasurementId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID ?? "";
export const GA_MEASUREMENT_ID = /^G-[A-Z0-9]+$/.test(configuredMeasurementId)
  ? configuredMeasurementId
  : "";
export const GA_CONSENT_STORAGE_KEY = "epic.analytics.consent";
export const GA_CONSENT_EVENT = "epic:analytics-consent-change";

export function hasAnalyticsConsent(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(GA_CONSENT_STORAGE_KEY) === "granted";
  } catch {
    return false;
  }
}

/** GA4 e-commerce item object (recommended schema), prices numeric in VND. */
export type GaItem = {
  item_id: string;
  item_name: string;
  item_variant?: string;
  price?: number;
  quantity?: number;
};

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

/** Core fire-and-forget push; no-op outside the browser or without gtag. */
export function trackEvent(name: string, params: Record<string, unknown> = {}) {
  if (typeof window === "undefined") return;
  if (!GA_MEASUREMENT_ID || !hasAnalyticsConsent()) return;
  // Keep events in Google's standard queue while the lazy-loaded script is
  // still downloading. Calls made before consent are never queued.
  window.dataLayer = window.dataLayer ?? [];
  // Match Google's gtag bootstrap queue format (`dataLayer.push(arguments)`).
  window.gtag = window.gtag ?? function gtag() {
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer?.push(arguments);
  };
  window.gtag("event", name, params);
}

/**
 * item_id rule: a real WooCommerce variation gets "{slug}-{variationId}";
 * the quantity-multiplier fallback (or a plain bean) uses the bare slug.
 */
type VariationLike = Pick<PackVariation, "variationId" | "weightLabel" | "price" | "weightGrams">;

export function beanToGaItem(
  bean: Bean,
  quantity?: number,
  grind?: GrindType,
  variation?: VariationLike | null,
  roasting?: RoastType,
): GaItem {
  const variant = variation ?? null;
  const variantParts = [variant?.weightLabel, grind, roasting].filter(Boolean).join(" · ");
  return {
    item_id: variant?.variationId ? `${bean.slug}-${variant.variationId}` : bean.slug,
    item_name: bean.name,
    item_variant: variantParts || undefined,
    price: parseVndPrice(variant?.price ?? bean.price),
    quantity,
  };
}

export function cartLineToGaItem(item: CartItem): GaItem {
  return beanToGaItem(item.bean, item.quantity, item.grind, item.variation, item.roasting);
}

export function cartToGaItems(items: CartItem[]): GaItem[] {
  return items.map(cartLineToGaItem);
}

export function lineValue(item: CartItem): number {
  return parseVndPrice(item.variation?.price ?? item.bean.price) * item.quantity;
}

export function cartValue(items: CartItem[]): number {
  return items.reduce((sum, item) => sum + lineValue(item), 0);
}

// --- E-commerce funnel -----------------------------------------------------

export function trackViewItemList(items: GaItem[], listName?: string) {
  trackEvent("view_item_list", { item_list_name: listName, items });
}

export function trackSelectItem(item: GaItem, listName?: string) {
  trackEvent("select_item", { item_list_name: listName, items: [item] });
}

export function trackViewItem(item: GaItem) {
  trackEvent("view_item", {
    currency: "VND",
    value: (item.price ?? 0) * (item.quantity ?? 1),
    items: [item],
  });
}

export function trackAddToCart(item: CartItem) {
  trackEvent("add_to_cart", {
    currency: "VND",
    value: lineValue(item),
    items: [cartLineToGaItem(item)],
  });
}

export function trackRemoveFromCart(item: CartItem) {
  trackEvent("remove_from_cart", {
    currency: "VND",
    value: lineValue(item),
    items: [cartLineToGaItem(item)],
  });
}

export function trackBeginCheckout(items: CartItem[]) {
  trackEvent("begin_checkout", {
    currency: "VND",
    value: cartValue(items),
    items: cartToGaItems(items),
  });
}

export function trackAddShippingInfo(
  items: CartItem[],
  shippingTier?: string,
  discountAmount = 0,
  coupon?: string,
) {
  trackEvent("add_shipping_info", {
    currency: "VND",
    value: Math.max(0, cartValue(items) - discountAmount),
    shipping_tier: shippingTier,
    coupon,
    items: cartToGaItems(items),
  });
}

export function trackAddPaymentInfo(
  items: CartItem[],
  paymentType: string,
  discountAmount = 0,
  coupon?: string,
) {
  trackEvent("add_payment_info", {
    currency: "VND",
    value: Math.max(0, cartValue(items) - discountAmount),
    payment_type: paymentType,
    coupon,
    items: cartToGaItems(items),
  });
}

export function trackPurchase({
  transactionId,
  value,
  shipping,
  coupon,
  items,
}: {
  transactionId: string;
  value: number;
  shipping?: number;
  coupon?: string;
  items: GaItem[];
}) {
  trackEvent("purchase", {
    currency: "VND",
    transaction_id: transactionId,
    value,
    shipping,
    coupon,
    items,
  });
}

/** Convert the customer-facing receipt into ecommerce items without sending customer fields. */
export function receiptToGaItems(
  receiptItems: Array<{
    productSlug: string;
    variationId?: number;
    name: string;
    grind: string;
    roasting: string;
    packLabel: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
  }>,
  cartItems: CartItem[],
  subtotal: number,
  discountAmount: number,
): GaItem[] {
  const ratio = subtotal > 0 ? Math.max(0, subtotal - discountAmount) / subtotal : 1;
  return receiptItems.map((line) => {
    const cartMatch = cartItems.find((item) =>
      item.bean.name === line.name &&
      item.grind === line.grind &&
      item.roasting === line.roasting &&
      (item.variation?.weightLabel ?? "") === line.packLabel,
    );
    const fallbackId = cartMatch?.variation?.variationId
      ? `${cartMatch.bean.slug}-${cartMatch.variation.variationId}`
      : cartMatch?.bean.slug ?? line.name;
    return {
      item_id: line.variationId
        ? `${line.productSlug}-${line.variationId}`
        : line.productSlug || fallbackId,
      item_name: line.name,
      item_variant: [line.packLabel, line.grind, line.roasting].filter(Boolean).join(" · "),
      price: (line.lineTotal * ratio) / Math.max(1, line.quantity),
      quantity: line.quantity,
    };
  });
}

export function claimPurchaseEvent(transactionId: string): boolean {
  if (typeof window === "undefined" || !transactionId) return false;
  const key = `epic.analytics.purchase.${transactionId}`;
  try {
    if (!hasAnalyticsConsent()) return false;
    if (window.localStorage.getItem(key)) return false;
    window.localStorage.setItem(key, "sent");
    return true;
  } catch {
    return false;
  }
}

// --- Engagement ------------------------------------------------------------

export function trackLead(leadType: string, extra: Record<string, unknown> = {}) {
  trackEvent("generate_lead", { lead_type: leadType, ...extra });
}

/** Core Web Vitals as GA4 events (non_interaction so they don't count as bounces). */
export function trackWebVitals(metric: { name: string; value: number; id: string }) {
  trackEvent(metric.name, {
    value: Math.round(metric.name === "CLS" ? metric.value * 1000 : metric.value),
    event_label: metric.id,
    non_interaction: true,
  });
}
