import type { Promotion } from "@/lib/promotion";

/**
 * January 2027 automatic-machine rental creative for the homepage promotion
 * popup. Kept as a separate creative from the live Kenya flash-sale popup so
 * each campaign has its own lifecycle, seen-state cadence, analytics id and
 * CTA destination.
 *
 * Announcement starts immediately (deployment day 2026-12-21) and stays active
 * through January 31, 2027 in Vietnam; the exclusive end boundary matches the
 * existing coffee-month campaign lifecycle convention.
 */
export const MACHINE_RENTAL_PROMOTION_ID = "machine_rental_2027_01";
export const MACHINE_RENTAL_PROMOTION_CREATIVE = "machine-rental-2027-01";
export const MACHINE_RENTAL_POPUP_STARTS_AT = Date.parse("2026-12-21T00:00:00+07:00");
export const MACHINE_RENTAL_POPUP_ENDS_AT = Date.parse("2027-02-01T00:00:00+07:00");
export const MACHINE_RENTAL_POPUP_OPEN_DELAY_MS = 1400;
export const MACHINE_RENTAL_POPUP_SEEN_PREFIX = "epic.machine-rental-2027.promotion_seen";

export function isMachineRentalPromotionActive(now = Date.now()): boolean {
  return now >= MACHINE_RENTAL_POPUP_STARTS_AT && now < MACHINE_RENTAL_POPUP_ENDS_AT;
}

export function shouldShowMachineRentalPromotion(
  hasSeenToday: boolean,
  now = Date.now(),
): boolean {
  return !hasSeenToday && isMachineRentalPromotionActive(now);
}

/** Stable analytics/exposure identity; `slot` defaults to the homepage modal. */
export function machineRentalPromotion(slot: Promotion["slot"] = "home_modal"): Promotion {
  return {
    id: MACHINE_RENTAL_PROMOTION_ID,
    name: "EPIC automatic machine rental — January 2027",
    creative: MACHINE_RENTAL_PROMOTION_CREATIVE,
    slot,
  };
}

function dayKey(now: Date): string {
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

/** Once-per-visitor-per-day cadence, matching the existing homepage popup. */
export function machineRentalSeenKey(now = new Date()): string {
  return `${MACHINE_RENTAL_POPUP_SEEN_PREFIX}.${dayKey(now)}`;
}

export function hasSeenMachineRentalPromotion(now = new Date()): boolean {
  if (typeof window === "undefined") return false;
  const key = machineRentalSeenKey(now);
  try {
    return window.localStorage.getItem(key) === "1";
  } catch {
    try {
      return window.sessionStorage.getItem(key) === "1";
    } catch {
      return false;
    }
  }
}

export function rememberMachineRentalPromotion(now = new Date()): void {
  if (typeof window === "undefined") return;
  const key = machineRentalSeenKey(now);
  try {
    window.localStorage.setItem(key, "1");
  } catch {
    try {
      window.sessionStorage.setItem(key, "1");
    } catch {
      // A storage-disabled browser can still close the dialog for this page.
    }
  }
}
