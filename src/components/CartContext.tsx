"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { Bean, GrindType, PackVariation } from "@/lib/data";
import { DEFAULT_GRIND, isGrindType } from "@/lib/data";
import { parseVndPrice } from "@/lib/currency";
import { trackAddToCart, trackRemoveFromCart } from "@/lib/analytics";

const STORAGE_KEY = "epic.cart.v1";

/** Cached display copy of the WooCommerce variation this line was added as — never trusted for money; the server re-resolves by `variationId` (see resolveCartLines in src/lib/cart.ts). */
export type CartItemVariation = Pick<PackVariation, "variationId" | "weightLabel" | "price" | "weightGrams">;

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
  /**
   * Which real WooCommerce pack-size variation this line is, if the
   * product has any (see Bean.variations in src/lib/data.ts) — also part
   * of the line's identity, so 250g and 500g of the same bean+grind are
   * two separate lines with their own price. `undefined`/`null` for a
   * product still using the PACK_OPTIONS quantity-multiplier fallback.
   */
  variation?: CartItemVariation | null;
};

/** Two lines are the same cart line iff bean + grind + variation all match — variationId comparison treats undefined and null as equal (both mean "no real variation, quantity-multiplier fallback"). */
function sameLine(
  item: { bean: Bean; grind: GrindType; variation?: CartItemVariation | null },
  slug: string,
  grind: GrindType,
  variationId: number | null,
): boolean {
  return (
    item.bean.slug === slug &&
    item.grind === grind &&
    (item.variation?.variationId ?? null) === variationId
  );
}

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

function isStoredVariation(value: unknown): value is CartItemVariation {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.variationId === "number" &&
    typeof v.weightLabel === "string" &&
    typeof v.price === "string" &&
    typeof v.weightGrams === "number"
  );
}

type CartContextValue = {
  items: CartItem[];
  count: number;
  subtotal: number;
  totalWeightGrams: number;
  addToBag: (bean: Bean, quantity?: number, grind?: GrindType, variation?: CartItemVariation | null) => void;
  updateQuantity: (slug: string, grind: GrindType, variationId: number | null, quantity: number) => void;
  /** Moves a line's quantity to a different grind, merging into an existing
   *  line for that (slug, newGrind, variationId) triple if one is already in the bag. */
  updateGrind: (slug: string, oldGrind: GrindType, newGrind: GrindType, variationId: number | null) => void;
  removeItem: (slug: string, grind: GrindType, variationId: number | null) => void;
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
      // Carts saved before variations existed simply have no `variation`
      // field — falls back to null (quantity-multiplier line) rather than
      // being dropped.
      variation: isStoredVariation((item as { variation?: unknown }).variation)
        ? ((item as CartItem).variation as CartItemVariation)
        : null,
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

  // Latest cart snapshot for the analytics calls in the callbacks below,
  // which are deliberately stable (`[]` deps) and can't read `items`
  // directly — the ref stays in sync via the persistence effect.
  const itemsRef = useRef<CartItem[]>([]);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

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

  const addToBag = useCallback(
    (bean: Bean, quantity = 1, grind: GrindType = DEFAULT_GRIND, variation: CartItemVariation | null = null) => {
      setItems((prev) => {
        const variationId = variation?.variationId ?? null;
        const existing = prev.find((i) => sameLine(i, bean.slug, grind, variationId));
        if (existing) {
          return prev.map((i) =>
            i === existing ? { ...i, quantity: i.quantity + quantity } : i,
          );
        }
        return [...prev, { bean, quantity, grind, variation }];
      });
      setPulse((p) => p + 1);
      setIsSidebarOpen(true);
      trackAddToCart({ bean, quantity, grind, variation: variation ?? null });
    },
    [],
  );

  const updateQuantity = useCallback(
    (slug: string, grind: GrindType, variationId: number | null, quantity: number) => {
      if (quantity < 1) {
        // Firing outside the updater so StrictMode's double-invoke can't
        // push the analytics event twice.
        const removed = itemsRef.current.find((i) => sameLine(i, slug, grind, variationId));
        if (removed) trackRemoveFromCart(removed);
        setItems((prev) => prev.filter((i) => !sameLine(i, slug, grind, variationId)));
        return;
      }
      setItems((prev) =>
        prev.map((i) =>
          sameLine(i, slug, grind, variationId) ? { ...i, quantity: Math.floor(quantity) } : i,
        ),
      );
    },
    [],
  );

  const updateGrind = useCallback(
    (slug: string, oldGrind: GrindType, newGrind: GrindType, variationId: number | null) => {
      if (oldGrind === newGrind) return;
      setItems((prev) => {
        const source = prev.find((i) => sameLine(i, slug, oldGrind, variationId));
        if (!source) return prev;
        const target = prev.find((i) => sameLine(i, slug, newGrind, variationId));
        if (!target) {
          return prev.map((i) => (i === source ? { ...i, grind: newGrind } : i));
        }
        // A line for (slug, newGrind, variationId) already exists — merge
        // quantities into it and drop the source line, rather than ending
        // up with two lines for the same bean+grind+variation triple.
        return prev
          .map((i) => (i === target ? { ...i, quantity: i.quantity + source.quantity } : i))
          .filter((i) => i !== source);
      });
    },
    [],
  );

  const removeItem = useCallback((slug: string, grind: GrindType, variationId: number | null) => {
    const removed = itemsRef.current.find((i) => sameLine(i, slug, grind, variationId));
    if (removed) trackRemoveFromCart(removed);
    setItems((prev) => prev.filter((i) => !sameLine(i, slug, grind, variationId)));
  }, []);

  const clear = useCallback(() => setItems([]), []);

  const openSidebar = useCallback(() => setIsSidebarOpen(true), []);
  const closeSidebar = useCallback(() => setIsSidebarOpen(false), []);
  const toggleSidebar = useCallback(() => setIsSidebarOpen((v) => !v), []);

  const value = useMemo(() => {
    const count = items.reduce((sum, i) => sum + i.quantity, 0);
    // A line with a real variation prices/weighs off that variation, never
    // the parent bean's own (often just the cheapest-variation) price —
    // display only, the server re-resolves authoritatively at checkout.
    const subtotal = items.reduce(
      (sum, i) => sum + parseVndPrice(i.variation?.price ?? i.bean.price) * i.quantity,
      0,
    );
    const totalWeightGrams = items.reduce(
      (sum, i) => sum + (i.variation?.weightGrams ?? i.bean.weightGrams) * i.quantity,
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
