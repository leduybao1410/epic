import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CHECKOUT_DRAFT_KEY,
  CHECKOUT_DRAFT_TTL_MS,
  clearCheckoutDraft,
  emptyCheckoutDraft,
  hasCheckoutDraftData,
  loadCheckoutDraft,
  saveCheckoutDraft,
} from "@/lib/checkoutDraft";

function makeStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => (store.has(k) ? (store.get(k) as string) : null),
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    _store: store,
  };
}

let storage: ReturnType<typeof makeStorage>;

beforeEach(() => {
  storage = makeStorage();
  vi.stubGlobal("window", { localStorage: storage });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("hasCheckoutDraftData", () => {
  it("is false for empty or missing drafts", () => {
    expect(hasCheckoutDraftData(null)).toBe(false);
    expect(hasCheckoutDraftData(undefined)).toBe(false);
    expect(hasCheckoutDraftData(emptyCheckoutDraft())).toBe(false);
  });

  it("is true once any customer-typed field is present", () => {
    expect(hasCheckoutDraftData({ name: "An" })).toBe(true);
    expect(hasCheckoutDraftData({ email: "a@b.co" })).toBe(true);
    expect(hasCheckoutDraftData({ newProvinceId: "79" })).toBe(true);
    expect(hasCheckoutDraftData({ shippingNote: "gọi trước" })).toBe(false); // shippingNote alone isn't enough
  });

  it("ignores derived display names without an id", () => {
    expect(hasCheckoutDraftData({ newProvinceName: "Ho Chi Minh" })).toBe(false);
  });
});

describe("checkout draft storage", () => {
  it("round-trips a saved draft", () => {
    saveCheckoutDraft({ ...emptyCheckoutDraft(), name: "An", phone: "0900000000", savedAt: Date.now() });
    expect(loadCheckoutDraft()?.name).toBe("An");
    expect(loadCheckoutDraft()?.phone).toBe("0900000000");
  });

  it("drops and removes an expired draft", () => {
    const savedAt = Date.now() - CHECKOUT_DRAFT_TTL_MS - 1000;
    saveCheckoutDraft({ ...emptyCheckoutDraft(), name: "Old", savedAt });
    expect(loadCheckoutDraft()).toBeNull();
    expect(storage.getItem(CHECKOUT_DRAFT_KEY)).toBeNull();
  });

  it("drops and removes corrupt JSON", () => {
    storage.setItem(CHECKOUT_DRAFT_KEY, "{not json");
    expect(loadCheckoutDraft()).toBeNull();
    expect(storage.getItem(CHECKOUT_DRAFT_KEY)).toBeNull();
  });

  it("drops a stored draft that has no data", () => {
    saveCheckoutDraft({ ...emptyCheckoutDraft(), savedAt: Date.now() });
    expect(loadCheckoutDraft()).toBeNull();
  });

  it("clears on demand", () => {
    saveCheckoutDraft({ ...emptyCheckoutDraft(), name: "An", savedAt: Date.now() });
    clearCheckoutDraft();
    expect(loadCheckoutDraft()).toBeNull();
  });
});
