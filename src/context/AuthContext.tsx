"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

/** Client-safe mirror of the server Session (see src/lib/auth.ts). */
export type AuthSession = {
  sub: string;
  email: string;
  name: string;
  picture: string | null;
  accountId: number | null;
  wcCustomerId: number | null;
};

type AuthContextValue = {
  session: AuthSession | null;
  /** True until the first /api/auth/session round-trip resolves. */
  loading: boolean;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/session", { cache: "no-store" });
      const data = (await res.json()) as { session?: AuthSession | null };
      setSession(data.session ?? null);
    } catch {
      setSession(null);
    }
  }, []);

  useEffect(() => {
    // One-time read of an external system (the session cookie via the API) on
    // mount — same pattern CartContext uses for localStorage hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh().finally(() => setLoading(false));
  }, [refresh]);

  const signOut = useCallback(async () => {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    setSession(null);
  }, []);

  return (
    <AuthContext.Provider value={{ session, loading, refresh, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within an AuthProvider");
  return ctx;
}
