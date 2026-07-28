"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import type { Bean } from "@/lib/data";

type CartContextValue = {
  count: number;
  addToBag: (bean: Bean) => void;
};

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<Bean[]>([]);

  const addToBag = useCallback((bean: Bean) => {
    setItems((prev) => [...prev, bean]);
  }, []);

  const value = useMemo(
    () => ({ count: items.length, addToBag }),
    [items, addToBag],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used within CartProvider");
  return ctx;
}
