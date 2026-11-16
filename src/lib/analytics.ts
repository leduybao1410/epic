import type { CartItem } from "@/components/CartContext";
import type { Bean, GrindType, PackVariation, RoastType } from "@/lib/data";
import { parseVndPrice } from "@/lib/currency";
import { readPromotionExposure } from "@/lib/promotion";

/**
 * PostHog product analytics.
 *
 * The event names below are unchanged from the GA4 era on purpose: every
 * storefront component already calls these helpers, so switching the transport
 * must not change the measurement contract. PostHog receives the same
 * e-commerce events (`view_item`, `add_to_cart`, `purchase`, …) plus the
 * promotion events that GA4 never got (`view_promotion`, `select_promotion`,
 * `promotion_dismiss`).
 *
 * How it loads:
 *  - Nothing is sent, and posthog-js is never even imported, until the visitor
 *    accepts analytics. The consent prompt lives in
 *    src/components/AnalyticsConsent.tsx; the loader lives in
 *    src/components/PostHogAnalytics.tsx.
 *  - posthog-js is a dynamic import so its ~150KB never blocks the hero. While
 *    it downloads, events queue in memory here and flush as soon as the client
 *    is ready — calls made before consent are dropped, not queued.
 *  - Requests go through the same-origin `/ingest` rewrite (next.config.ts) so
 *    ad blockers don't silently remove the site's own analytics.
 *
 * Every price is a raw number in VND (see src/lib/currency.ts) with
 * `currency: "VND"`, so the PostHog revenue dashboards can use event revenue.
 */

const configuredKey = process.env.NEXT_PUBLIC_POSTHOG_KEY ?? "";
/** PostHog public project key — browser-safe by design (write-only ingest). */
export const POSTHOG_KEY = /^phc_[A-Za-z0-9]+$/.test(configuredKey) ? configuredKey : "";
/** Same-origin proxy path; next.config.ts forwards it to PostHog US Cloud. */
export const POSTHOG_HOST = process.env.NEXT_PUBLIC_POSTHOG_HOST || "/ingest";
/** Human-facing host, used for links from events (not for ingestion). */
export const POSTHOG_UI_HOST = "https://us.posthog.com";

export const ANALYTICS_CONSENT_STORAGE_KEY = "epic.analytics.consent";
export const ANALYTICS_CONSENT_EVENT = "epic:analytics-consent-change";
/** Fired by any surface (e.g. the footer's "Cookie settings" link) that wants
 *  to reopen the consent prompt. The prompt itself lives in
 *  src/components/AnalyticsConsent.tsx and listens for this event, so no
 *  shared React state is needed between distant parts of the layout. */
export const ANALYTICS_CONSENT_OPEN_EVENT = "epic:analytics-consent-open";

let inMemoryConsent: "granted" | "denied" | null = null;

export function setAnalyticsConsent(choice: "granted" | "denied") {
  inMemoryConsent = choice;
}

export function openAnalyticsConsent(): boolean {
  if (typeof window === "undefined" || !POSTHOG_KEY) return false;
  window.dispatchEvent(new CustomEvent(ANALYTICS_CONSENT_OPEN_EVENT));
  return true;
}

export function hasAnalyticsConsent(): boolean {
  if (typeof window === "undefined") return false;
  if (inMemoryConsent) return inMemoryConsent === "granted";
  try {
    return window.localStorage.getItem(ANALYTICS_CONSENT_STORAGE_KEY) === "granted";
  } catch {
    return false;
  }
}

type QueuedEvent = { name: string; params: Record<string, unknown> };
type PostHogClient = import("posthog-js").PostHogInterface;

let client: PostHogClient | null = null;
/** True only after posthog-js has finished its own init. Capturing earlier is
 *  dropped by the SDK (it does not buffer), which silently lost every event
 *  captured during the first tick — so events stay in our queue until then. */
let ready = false;
let loading: Promise<PostHogClient | null> | null = null;
const pending: QueuedEvent[] = [];
/** Enough for a burst of clicks during the first paint, small enough to never
 *  hold an unbounded amount of data if the script is blocked by the network. */
const MAX_PENDING = 50;

function flushPending(instance: PostHogClient) {
  while (pending.length > 0) {
    const next = pending.shift();
    if (!next) break;
    instance.capture(next.name, next.params);
  }
}

function loadClient(): Promise<PostHogClient | null> {
  if (loading) return loading;
  loading = import("posthog-js")
    .then(({ default: posthog }) => {
      posthog.init(POSTHOG_KEY, {
        api_host: POSTHOG_HOST,
        ui_host: POSTHOG_UI_HOST,
        // Pageviews are captured by PostHogAnalytics so campaign parameters can
        // be sanitized first (see sanitizeCampaignAttribution).
        capture_pageview: false,
        capture_pageleave: true,
        // People profiles only when the visitor signs in; anonymous sessions
        // stay anonymous rather than minting a profile per browser.
        person_profiles: "identified_only",
        persistence: "localStorage+cookie",
        // Autocapture would collect form field values on checkout/account
        // pages. The site never sends customer name/phone/address to
        // analytics, so it stays off and we rely on the explicit events below.
        autocapture: false,
        // Session replay would record checkout, account and order pages. Off
        // until it is configured with masking for input + text.
        disable_session_recording: true,
        // Web vitals + page load timings, replacing @vercel/speed-insights.
        capture_performance: true,
        cross_subdomain_cookie: false,
        loaded: (ph) => {
          client = ph;
          ready = true;
          flushPending(ph);
        },
      });
      // `loaded` fires after the remote config resolves. Keep a reference for
      // getAnalyticsDistinctId, but do NOT flush here — posthog-js drops
      // capture() calls made before it is loaded.
      client = posthog;
      return posthog;
    })
    .catch(() => {
      loading = null;
      return null;
    });
  return loading;
}

/** Start posthog-js if (and only if) analytics is configured and consented. */
export function initializeAnalytics(): boolean {
  if (typeof window === "undefined" || !POSTHOG_KEY || !hasAnalyticsConsent()) return false;
  if (ready) return true;
  void loadClient();
  return true;
}

/** Queue an event and report whether the browser accepted it. */
export function trackEvent(name: string, params: Record<string, unknown> = {}): boolean {
  if (!initializeAnalytics()) return false;
  if (ready && client) client.capture(name, params);
  else if (pending.length < MAX_PENDING) pending.push({ name, params });
  return true;
}

/** React to the consent banner: start capturing, or stop and forget. */
export function applyAnalyticsConsent(granted: boolean) {
  if (granted) {
    if (client) client.opt_in_capturing();
    initializeAnalytics();
    return;
  }
  pending.length = 0;
  if (client) {
    client.opt_out_capturing();
    client.reset();
  }
}

/** Anonymous PostHog id for the current browser, or null without consent.
 *  Stored on the order as `_epic_analytics_id` so a later server-side purchase
 *  event (Measurement-Protocol equivalent) can join the same session. */
export function getAnalyticsDistinctId(): string | null {
  if (!POSTHOG_KEY || !hasAnalyticsConsent()) return null;
  return client?.get_distinct_id() ?? null;
}

export function resetAnalytics() {
  client?.reset();
}

/** One pageview per route change — the single source, since the SDK's
 *  automatic pageview capture is disabled. */
export function trackPageview(input: {
  pathname: string;
  pageLocation: string;
  title: string;
  locale?: string;
}): boolean {
  return trackEvent("$pageview", {
    $current_url: input.pageLocation,
    page_path: input.pathname,
    page_title: input.title,
    ...(input.locale ? { site_locale: input.locale } : {}),
  });
}

export function trackUxClick(
  action: "browse_coffee" | "quick_view" | "view_details" | "add_to_cart" | "brew_method" | "catalog_filter" | "retry_variations" | "site_search_select",
  placement: "home_hero" | "brew_showcase" | "home_product_card" | "catalog" | "quick_view" | "product_detail" | "checkout" | "header_search",
  locale: string,
) {
  return trackEvent("ux_click", { action, placement, locale });
}

export function trackCheckoutError(
  code: "missing_fields" | "invalid_phone" | "shipping_quote" | "turnstile" | "server_rejected" | "submit_failed",
  field: "form" | "name" | "phone" | "address" | "shipping" | "verification" | "payment",
  locale: string,
) {
  return trackEvent("checkout_error", { error_code: code, field_group: field, locale });
}

/**
 * item_id rule: a real WooCommerce variation gets "{slug}-{variationId}";
 * the quantity-multiplier fallback (or a plain bean) uses the bare slug.
 */
type VariationLike = Pick<PackVariation, "variationId" | "weightLabel" | "price" | "weightGrams">;

/** PostHog event item shape (the historical name `GaItem` is kept as an alias
 *  so existing imports keep working after the GA4 removal). */
export type AnalyticsItem = {
  item_id: string;
  item_name: string;
  item_variant?: string;
  price?: number;
  quantity?: number;
};

export type GaItem = AnalyticsItem;

export function beanToGaItem(
  bean: Bean,
  quantity?: number,
  grind?: GrindType,
  variation?: VariationLike | null,
  roasting?: RoastType,
): AnalyticsItem {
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

export function cartLineToGaItem(item: CartItem): AnalyticsItem {
  return beanToGaItem(item.bean, item.quantity, item.grind, item.variation, item.roasting);
}

export function cartToGaItems(items: CartItem[]): AnalyticsItem[] {
  return items.map(cartLineToGaItem);
}

export function lineValue(item: CartItem): number {
  return parseVndPrice(item.variation?.price ?? item.bean.price) * item.quantity;
}

export function cartValue(items: CartItem[]): number {
  return items.reduce((sum, item) => sum + lineValue(item), 0);
}

// --- E-commerce funnel -----------------------------------------------------

/** Any exposure recorded earlier in this browser is attached to the rest of
 *  the funnel, so PostHog can break down carts, checkouts and purchases by the
 *  promotion that brought the visitor in. */
function withPromotion(): Record<string, unknown> {
  const exposure = readPromotionExposure();
  return exposure
    ? { promotion_id: exposure.id, creative_slot: exposure.slot }
    : {};
}

export function trackViewItemList(items: AnalyticsItem[], listName?: string) {
  return trackEvent("view_item_list", { item_list_name: listName, items });
}

export function trackSelectItem(item: AnalyticsItem, listName?: string) {
  return trackEvent("select_item", { item_list_name: listName, items: [item] });
}

export function trackViewItem(item: AnalyticsItem) {
  return trackEvent("view_item", {
    currency: "VND",
    value: (item.price ?? 0) * (item.quantity ?? 1),
    ...withPromotion(),
    items: [item],
  });
}

export function trackAddToCart(item: CartItem) {
  return trackEvent("add_to_cart", {
    currency: "VND",
    value: lineValue(item),
    ...withPromotion(),
    items: [cartLineToGaItem(item)],
  });
}

export function trackRemoveFromCart(item: CartItem) {
  return trackEvent("remove_from_cart", {
    currency: "VND",
    value: lineValue(item),
    items: [cartLineToGaItem(item)],
  });
}

export function trackBeginCheckout(items: CartItem[]) {
  return trackEvent("begin_checkout", {
    currency: "VND",
    value: cartValue(items),
    ...withPromotion(),
    items: cartToGaItems(items),
  });
}

export function trackAddShippingInfo(
  items: CartItem[],
  shippingTier?: string,
  discountAmount = 0,
  coupon?: string,
) {
  return trackEvent("add_shipping_info", {
    currency: "VND",
    value: Math.max(0, cartValue(items) - discountAmount),
    shipping_tier: shippingTier,
    coupon,
    ...withPromotion(),
    items: cartToGaItems(items),
  });
}

export function trackAddPaymentInfo(
  items: CartItem[],
  paymentType: string,
  discountAmount = 0,
  coupon?: string,
) {
  return trackEvent("add_payment_info", {
    currency: "VND",
    value: Math.max(0, cartValue(items) - discountAmount),
    payment_type: paymentType,
    coupon,
    ...withPromotion(),
    items: cartToGaItems(items),
  });
}

export function trackPurchase({
  transactionId,
  value,
  shipping,
  coupon,
  items,
  promotion,
}: {
  transactionId: string;
  value: number;
  shipping?: number;
  coupon?: string;
  items: AnalyticsItem[];
  promotion?: { promotion_id: string; creative_slot: string } | null;
}) {
  return trackEvent("purchase", {
    currency: "VND",
    transaction_id: transactionId,
    value,
    shipping,
    coupon,
    ...(promotion
      ? { promotion_id: promotion.promotion_id, creative_slot: promotion.creative_slot }
      : withPromotion()),
    items,
  });
}

/** Convert the customer-facing receipt into ecommerce items without sending customer fields. */
export function receiptToGaItems(
  receiptItems: Array<{
    productSlug: string;
    variationId?: number;
    name: string;
    grind?: string;
    roasting?: string;
    packLabel: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
  }>,
  cartItems: CartItem[],
  subtotal: number,
  discountAmount: number,
): AnalyticsItem[] {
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

export function hasClaimedPurchaseEvent(transactionId: string): boolean {
  if (typeof window === "undefined" || !transactionId) return false;
  try {
    return Boolean(window.localStorage.getItem(`epic.analytics.purchase.${transactionId}`));
  } catch {
    return false;
  }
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

// --- Promotion / campaign --------------------------------------------------

/**
 * Promotion identity is shared by the banner strip, the popup and the order
 * meta, so a click and the order it produces carry the same id. The shape
 * lives in src/lib/promotion.ts; this module only knows how to report it.
 */
export type PromotionRef = {
  id: string;
  name: string;
  creative: string;
  slot: string;
};

function promotionParams(promotion: PromotionRef) {
  return {
    promotion_id: promotion.id,
    promotion_name: promotion.name,
    creative_name: promotion.creative,
    creative_slot: promotion.slot,
  };
}

export function trackPromotionView(promotion: PromotionRef) {
  return trackEvent("view_promotion", promotionParams(promotion));
}

export function trackPromotionSelect(promotion: PromotionRef, items?: AnalyticsItem[]) {
  return trackEvent("select_promotion", {
    ...promotionParams(promotion),
    ...(items && items.length > 0 ? { items } : {}),
  });
}

export function trackPromotionDismiss(
  promotion: PromotionRef,
  dismissMethod: "button" | "backdrop" | "escape" | "auto",
  timeVisibleMs: number,
) {
  return trackEvent("promotion_dismiss", {
    ...promotionParams(promotion),
    dismiss_method: dismissMethod,
    time_visible_ms: Math.max(0, Math.round(timeVisibleMs)),
  });
}

export function trackPromotionSuppressed(promotion: PromotionRef, reason: "frequency_cap" | "out_of_stock") {
  return trackEvent("promotion_suppressed", {
    ...promotionParams(promotion),
    reason,
  });
}

// --- Engagement ------------------------------------------------------------

export function trackLead(leadType: string, extra: Record<string, unknown> = {}) {
  return trackEvent("generate_lead", { lead_type: leadType, ...extra });
}
