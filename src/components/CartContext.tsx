"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { Bean } from "@/lib/data";
import { parseVndPrice } from "@/lib/currency";

const STORAGE_KEY = "epic.cart.v1";

export type CartItem = {
  bean: Bean;
  quantity: number;
};

/**
 * The full Bean (as fetched live from WooCommerce when it was added to the
 * bag) is cached in localStorage alongside the quantity, purely so the cart
 * has something to display before the next server round-trip. This is a
 * display cache only — it is never trusted for pricing. The fee and
 * checkout endpoints re-resolve every {slug, quantity} against the live
 * WooCommerce catalog server-side (see resolveCartLines in src/lib/cart.ts),
 * so a stale cached price/stock here can't affect what the customer is
 * actually charged.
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
  addToBag: (bean: Bean, quantity?: number) => void;
  updateQuantity: (slug: string, quantity: number) => void;
  removeItem: (slug: string) => void;
  clear: () => void;
};

const CartContext = createContext<CartContextValue | null>(null);

function loadStoredCart(): CartItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(isStoredCartItem)
      .map((item) => ({ bean: item.bean, quantity: Math.floor(item.quantity) }));
  } catch {
    return [];
  }
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [hydrated, setHydrated] = useState(false);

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

  const addToBag = useCallback((bean: Bean, quantity = 1) => {
    setItems((prev) => {
      const existing = prev.find((i) => i.bean.slug === bean.slug);
      if (existing) {
        return prev.map((i) =>
          i.bean.slug === bean.slug ? { ...i, quantity: i.quantity + quantity } : i,
        );
      }
      return [...prev, { bean, quantity }];
    });
  }, []);

  const updateQuantity = useCallback((slug: string, quantity: number) => {
    setItems((prev) => {
      if (quantity < 1) {
        return prev.filter((i) => i.bean.slug !== slug);
      }
      return prev.map((i) =>
        i.bean.slug === slug ? { ...i, quantity: Math.floor(quantity) } : i,
      );
    });
  }, []);

  const removeItem = useCallback((slug: string) => {
    setItems((prev) => prev.filter((i) => i.bean.slug !== slug));
  }, []);

  const clear = useCallback(() => setItems([]), []);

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
      removeItem,
      clear,
    };
  }, [items, addToBag, updateQuantity, removeItem, clear]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used within CartProvider");
  return ctx;
}
