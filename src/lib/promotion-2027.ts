/**
 * January 2027 EPIC automatic-machine promotion.
 *
 * The offer terms are intentionally centralized here so the storefront page,
 * structured data, wholesale entry point and tests cannot drift. Only the
 * published terms belong in this module — never internal sales incentives.
 */
export const PROMOTION_INDEX_PATH = "/promotion";
export const RENTAL_PROMOTION_PATH = "/promotion/thue-may-pha-che-tu-dong-2027";

export const RENTAL_PROMOTION_TERMS = {
  campaign: "January 2027",
  standardMonthlyRentVnd: 1_800_000,
  epicCoffeeCustomerMonthlyRentVnd: 1_500_000,
  depositVnd: 10_000_000,
  contractMonths: 6,
  newMachinePriceVnd: 26_000_000,
  displayMachinePriceVnd: 18_000_000,
  salesWarrantyMonths: 12,
} as const;

/** Stable Vietnamese-style grouping (1.800.000 ₫) independent of server ICU. */
export function formatVnd(value: number): string {
  return `${String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ".")} ₫`;
}
