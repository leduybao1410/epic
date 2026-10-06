/**
 * Client-side "checkout draft": the name, phone, email and address a customer
 * has typed but not yet ordered. When a customer tries to leave the checkout
 * page with unfinished details, `CheckoutDraftGuard` offers to save this
 * snapshot; the checkout page re-fills it on the next visit.
 *
 * Stored in `localStorage` (survives tab close), namespaced and TTL-bounded.
 * Pure and dependency-free so it is safe to import from client components and
 * unit-testable in Node with a stubbed `window`.
 */

export const CHECKOUT_DRAFT_KEY = "epic.checkout.draft";

/** Drafts older than this are ignored (and removed on read). */
export const CHECKOUT_DRAFT_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export type CheckoutDraft = {
  name: string;
  phone: string;
  email: string;
  streetAddress: string;
  newProvinceId: string;
  newProvinceName: string;
  newWardId: string;
  newWardName: string;
  /** Optional delivery note (see src/lib/shippingNote.ts) — saved with the rest of the details. */
  shippingNote: string;
  /** Epoch ms when the draft was saved. */
  savedAt: number;
};

/** An all-empty draft, e.g. the baseline before the customer types anything. */
export function emptyCheckoutDraft(): CheckoutDraft {
  return {
    name: "",
    phone: "",
    email: "",
    streetAddress: "",
    newProvinceId: "",
    newProvinceName: "",
    newWardId: "",
    newWardName: "",
    shippingNote: "",
    savedAt: 0,
  };
}

/**
 * Whether a draft carries anything worth prompting the customer to save. Only
 * the fields the customer actually types count — the province/ward IDs are
 * enough (the names accompany them) but the derived names alone aren't.
 */
export function hasCheckoutDraftData(draft: Partial<CheckoutDraft> | null | undefined): boolean {
  if (!draft) return false;
  return Boolean(
    (draft.name ?? "").trim() ||
      (draft.phone ?? "").trim() ||
      (draft.email ?? "").trim() ||
      (draft.streetAddress ?? "").trim() ||
      (draft.newProvinceId ?? "").trim() ||
      (draft.newWardId ?? "").trim(),
  );
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** Defensively rebuilds a stored value into a CheckoutDraft (never throws). */
function normalize(raw: unknown): CheckoutDraft | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  return {
    name: asString(o.name),
    phone: asString(o.phone),
    email: asString(o.email),
    streetAddress: asString(o.streetAddress),
    newProvinceId: asString(o.newProvinceId),
    newProvinceName: asString(o.newProvinceName),
    newWardId: asString(o.newWardId),
    newWardName: asString(o.newWardName),
    shippingNote: asString(o.shippingNote),
    savedAt: typeof o.savedAt === "number" ? o.savedAt : 0,
  };
}

export function saveCheckoutDraft(draft: CheckoutDraft): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CHECKOUT_DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // Storage full/unavailable — the draft simply isn't kept.
  }
}

export function clearCheckoutDraft(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(CHECKOUT_DRAFT_KEY);
  } catch {
    // ignore
  }
}

/**
 * Reads the saved draft, dropping anything corrupt, empty, or older than
 * `CHECKOUT_DRAFT_TTL_MS` (and cleaning it from storage so it can't linger).
 */
export function loadCheckoutDraft(): CheckoutDraft | null {
  if (typeof window === "undefined") return null;

  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(CHECKOUT_DRAFT_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    clearCheckoutDraft();
    return null;
  }

  const draft = normalize(parsed);
  if (!draft || !hasCheckoutDraftData(draft)) {
    clearCheckoutDraft();
    return null;
  }
  if (!draft.savedAt || Date.now() - draft.savedAt > CHECKOUT_DRAFT_TTL_MS) {
    clearCheckoutDraft();
    return null;
  }
  return draft;
}
