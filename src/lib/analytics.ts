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

export const GA_MEASUREMENT_ID = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID ?? "";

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
  if (!window.gtag) return;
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
  trackEvent("view_item", { currency: "VND", value: item.price ?? 0, items: [item] });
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

export function trackAddShippingInfo(items: CartItem[], value: number, shippingTier?: string) {
  trackEvent("add_shipping_info", {
    currency: "VND",
    value,
    shipping_tier: shippingTier,
    items: cartToGaItems(items),
  });
}

export function trackAddPaymentInfo(items: CartItem[], value: number, paymentType: string) {
  trackEvent("add_payment_info", {
    currency: "VND",
    value,
    payment_type: paymentType,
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
  items: CartItem[];
}) {
  trackEvent("purchase", {
    currency: "VND",
    transaction_id: transactionId,
    value,
    shipping,
    coupon,
    items: cartToGaItems(items),
  });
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
