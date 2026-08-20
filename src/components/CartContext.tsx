"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { Bean, GrindType } from "@/lib/data";
import { DEFAULT_GRIND, isGrindType } from "@/lib/data";
import { parseVndPrice } from "@/lib/currency";

const STORAGE_KEY = "epic.cart.v1";

export type CartItem = {
  bean: Bean;
  quantity: number;
  /**
   * Grind/brew-method preference for this line — part of the line's
   * identity, not just display: the same bean added as "whole bean" and
   * again as "phin" are two separate lines (see addToBag below), the same
   * way a size/variant would be on a typical e-commerce cart.
   */
  grind: GrindType;
};

/**
 * The full Bean (as fetched live from WooCommerce when it was added to the
 * bag) is cached in localStorage alongside the quantity, purely so the cart
 * has something to display before the next server round-trip. This is a
 * display cache only — it is never trusted for pricing. The fee and
 * checkout endpoints re-resolve every {slug, quantity, grind} against the
 * live WooCommerce catalog server-side (see resolveCartLines in
 * src/lib/cart.ts), so a stale cached price/stock here can't affect what
 * the customer is actually charged.
 */
function isStoredCartItem(value: unknown): value is CartItem {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  const bean = v.bean as Record<string, unknown> | undefined;
  return (
    !!bean &&
    typeof bean === "object" &&
    typeof bean.slug === "string" &&
    typeof bean.name === "string" &&
    typeof v.quantity === "number" &&
    Number.isFinite(v.quantity) &&
    v.quantity >= 1
  );
}

type CartContextValue = {
  items: CartItem[];
  count: number;
  subtotal: number;
  totalWeightGrams: number;
  addToBag: (bean: Bean, quantity?: number, grind?: GrindType) => void;
  updateQuantity: (slug: string, grind: GrindType, quantity: number) => void;
  /** Moves a line's quantity to a different grind, merging into an existing
   *  line for that (slug, newGrind) pair if one is already in the bag. */
  updateGrind: (slug: string, oldGrind: GrindType, newGrind: GrindType) => void;
  removeItem: (slug: string, grind: GrindType) => void;
  clear: () => void;
  /**
   * Increments on every addToBag() call (and only that — not on hydration,
   * quantity edits, or removals). The header cart badge watches this to
   * trigger its "item added" bump animation without false-triggering when
   * the cart hydrates from localStorage on page load.
   */
  pulse: number;
  /** Slide-out cart sidebar open state, shared so any "Bag" control (nav, add-to-bag) can drive it. */
  isSidebarOpen: boolean;
  openSidebar: () => void;
  closeSidebar: () => void;
  toggleSidebar: () => void;
};

const CartContext = createContext<CartContextValue | null>(null);

function loadStoredCart(): CartItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isStoredCartItem).map((item) => ({
      bean: item.bean,
      quantity: Math.floor(item.quantity),
      // Carts saved before this field existed (or a corrupted value) fall
      // back to the default grind rather than being dropped.
      grind: isGrindType((item as { grind?: unknown }).grind)
        ? (item as CartItem).grind
        : DEFAULT_GRIND,
    }));
  } catch {
    return [];
  }
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [pulse, setPulse] = useState(0);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  // Cart lives client-side only (no accounts/backend to own it), so it's
  // loaded from localStorage after mount to avoid an SSR/client mismatch.
  // This is a one-time read of an external system (localStorage) on mount,
  // not derived/reset state, so the effect is the right tool here.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setItems(loadStoredCart());
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated || typeof window === "undefined") return;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  }, [items, hydrated]);

  const addToBag = useCallback((bean: Bean, quantity = 1, grind: GrindType = DEFAULT_GRIND) => {
    setItems((prev) => {
      const existing = prev.find((i) => i.bean.slug === bean.slug && i.grind === grind);
      if (existing) {
        return prev.map((i) =>
          i.bean.slug === bean.slug && i.grind === grind
            ? { ...i, quantity: i.quantity + quantity }
            : i,
        );
      }
      return [...prev, { bean, quantity, grind }];
    });
    setPulse((p) => p + 1);
    setIsSidebarOpen(true);
  }, []);

  const updateQuantity = useCallback((slug: string, grind: GrindType, quantity: number) => {
    setItems((prev) => {
      if (quantity < 1) {
        return prev.filter((i) => !(i.bean.slug === slug && i.grind === grind));
      }
      return prev.map((i) =>
        i.bean.slug === slug && i.grind === grind
          ? { ...i, quantity: Math.floor(quantity) }
          : i,
      );
    });
  }, []);

  const updateGrind = useCallback((slug: string, oldGrind: GrindType, newGrind: GrindType) => {
    if (oldGrind === newGrind) return;
    setItems((prev) => {
      const source = prev.find((i) => i.bean.slug === slug && i.grind === oldGrind);
      if (!source) return prev;
      const target = prev.find((i) => i.bean.slug === slug && i.grind === newGrind);
      if (!target) {
        return prev.map((i) => (i === source ? { ...i, grind: newGrind } : i));
      }
      // A line for (slug, newGrind) already exists — merge quantities into
      // it and drop the source line, rather than ending up with two lines
      // for the same bean+grind pair.
      return prev
        .map((i) => (i === target ? { ...i, quantity: i.quantity + source.quantity } : i))
        .filter((i) => i !== source);
    });
  }, []);

  const removeItem = useCallback((slug: string, grind: GrindType) => {
    setItems((prev) => prev.filter((i) => !(i.bean.slug === slug && i.grind === grind)));
  }, []);

  const clear = useCallback(() => setItems([]), []);

  const openSidebar = useCallback(() => setIsSidebarOpen(true), []);
  const closeSidebar = useCallback(() => setIsSidebarOpen(false), []);
  const toggleSidebar = useCallback(() => setIsSidebarOpen((v) => !v), []);

  const value = useMemo(() => {
    const count = items.reduce((sum, i) => sum + i.quantity, 0);
    const subtotal = items.reduce(
      (sum, i) => sum + parseVndPrice(i.bean.price) * i.quantity,
      0,
    );
    const totalWeightGrams = items.reduce(
      (sum, i) => sum + i.bean.weightGrams * i.quantity,
      0,
    );
    return {
      items,
      count,
      subtotal,
      totalWeightGrams,
      addToBag,
      updateQuantity,
      updateGrind,
      removeItem,
      clear,
      pulse,
      isSidebarOpen,
      openSidebar,
      closeSidebar,
      toggleSidebar,
    };
  }, [
    items,
    addToBag,
    updateQuantity,
    updateGrind,
    removeItem,
    clear,
    pulse,
    isSidebarOpen,
    openSidebar,
    closeSidebar,
    toggleSidebar,
  ]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used within CartProvider");
  return ctx;
}
