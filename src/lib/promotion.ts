/**
 * Promotion identity for the storefront's campaign surfaces (flash-sale strip,
 * flash-sale popup, Tháng Cà Phê banner/modal).
 *
 * One id is shared by three consumers:
 *  1. the analytics events (`view_promotion`, `select_promotion`, …),
 *  2. the exposure record kept in this browser, and
 *  3. the WooCommerce order meta (`_epic_promotion_id`) written at checkout.
 *
 * That shared id is what makes campaign ROI measurable: impressions and clicks
 * come from PostHog, revenue comes from WooCommerce, and both can be joined on
 * the same string without trusting either system alone.
 *
 * The exposure is deliberately stored outside React (localStorage) so the
 * popup, the banner and the checkout page — three different trees — all read
 * the same value without a shared context provider.
 */

export type PromotionSlot =
  | "home_top_strip"
  | "home_modal"
  | "site_modal"
  | "catalog_banner"
  | "product_banner"
  | "checkout_banner";

export type Promotion = {
  /** Stable, human-readable id: `flash_sale_kenya-kiambu-kiratina_12g`. */
  id: string;
  /** Shown in PostHog breakdowns; safe to rename. */
  name: string;
  /** Poster/asset name — the thing that changes per campaign wave. */
  creative: string;
  slot: PromotionSlot;
};

export type PromotionExposure = Promotion & {
  /** Epoch ms of the last time this browser interacted with the promotion. */
  exposedAt: number;
};

export const PROMOTION_EXPOSURE_KEY = "epic.promotion.exposure.v1";
/** Last-touch window. Longer than a coffee buying cycle, short enough that an
 *  old popup can't claim an unrelated order months later. */
export const PROMOTION_EXPOSURE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function coffeeMonthPromotion(slot: PromotionSlot = "catalog_banner"): Promotion {
  return {
    id: "coffee_month_freeship_2026_10",
    name: "Tháng Cà Phê 2026 — FREESHIP",
    creative: "coffee-month-2026-freeship",
    slot,
  };
}

/** Identity for the data-driven flash sale. Derived from the live WooCommerce
 *  offer so a new product/pack needs no code change to be measured. */
export function flashSalePromotion(
  offer: { slug: string; weightLabel: string; discountPercent: number },
  slot: PromotionSlot = "home_top_strip",
): Promotion {
  return {
    id: `flash_sale_${offer.slug}_${offer.weightLabel}`.replace(/\s+/g, "").toLowerCase(),
    name: `Flash sale ${offer.slug} ${offer.weightLabel} (−${offer.discountPercent}%)`,
    creative: "kenya-flash-sale-2026-11",
    slot,
  };
}

const PROMOTION_SLOTS: readonly PromotionSlot[] = [
  "home_top_strip",
  "home_modal",
  "site_modal",
  "catalog_banner",
  "product_banner",
  "checkout_banner",
];

function isPromotion(value: unknown): value is Promotion {
  if (!value || typeof value !== "object") return false;
  const input = value as Record<string, unknown>;
  return (
    typeof input.id === "string" &&
    input.id.length > 0 &&
    input.id.length <= 120 &&
    typeof input.name === "string" &&
    input.name.length <= 160 &&
    typeof input.creative === "string" &&
    input.creative.length <= 160 &&
    typeof input.slot === "string" &&
    (PROMOTION_SLOTS as readonly string[]).includes(input.slot)
  );
}

function storage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Record the promotion this visitor last interacted with. Called on click and
 *  when a popup/banner is actually shown. */
export function rememberPromotionExposure(promotion: Promotion): void {
  const store = storage();
  if (!store) return;
  try {
    const value: PromotionExposure = { ...promotion, exposedAt: Date.now() };
    store.setItem(PROMOTION_EXPOSURE_KEY, JSON.stringify(value));
  } catch {
    // Storage can be full or disabled; analytics must never break shopping.
  }
}

/** The exposure that should travel with this order, or null when it expired. */
export function readPromotionExposure(now = Date.now()): PromotionExposure | null {
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(PROMOTION_EXPOSURE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isPromotion(parsed)) return null;
    const exposedAt = (parsed as Record<string, unknown>).exposedAt;
    if (typeof exposedAt !== "number" || now - exposedAt > PROMOTION_EXPOSURE_TTL_MS) {
      store.removeItem(PROMOTION_EXPOSURE_KEY);
      return null;
    }
    return { ...parsed, exposedAt };
  } catch {
    return null;
  }
}

/** Server-side sanitizer for the checkout body — the browser value is never
 *  trusted, so anything malformed is dropped rather than written to an order. */
export function sanitizePromotionExposure(value: unknown): PromotionExposure | null {
  if (!isPromotion(value)) return null;
  const exposedAt = (value as Record<string, unknown>).exposedAt;
  return {
    id: value.id.slice(0, 120),
    name: value.name.slice(0, 160),
    creative: value.creative.slice(0, 160),
    slot: value.slot,
    exposedAt: typeof exposedAt === "number" && Number.isFinite(exposedAt) ? exposedAt : 0,
  };
}

/** WooCommerce order meta written at checkout/webhook, so revenue per
 *  promotion is queryable straight from the shop. */
export function promotionMetaData(value: unknown): { key: string; value: string }[] {
  const exposure = sanitizePromotionExposure(value);
  if (!exposure) return [];
  return [
    { key: "_epic_promotion_id", value: exposure.id },
    { key: "_epic_promotion_name", value: exposure.name },
    { key: "_epic_promotion_creative", value: exposure.creative },
    { key: "_epic_promotion_slot", value: exposure.slot },
    {
      key: "_epic_promotion_exposed_at",
      value: exposure.exposedAt > 0 ? new Date(exposure.exposedAt).toISOString() : "",
    },
  ];
}
