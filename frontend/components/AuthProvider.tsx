"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import type { User } from "@/lib/types";

type AuthState = {
  user: User | null;
  loading: boolean;
  login: (login: string, password: string) => Promise<User>;
  register: (username: string, email: string, password: string) => Promise<User>;
  logout: () => Promise<void>;
  /** Re-read the session after a sign-in that didn't go through login()/register() (phone, Google). */
  setSignedIn: (user: User) => void;
};

const AuthContext = createContext<AuthState | null>(null);

/** Knows who is logged in. The session itself lives in an httpOnly cookie set by the API. */
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .me()
      .then(setUser)
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (id: string, password: string) => {
    const u = await api.login(id, password);
    setUser(u);
    return u;
  }, []);

  const register = useCallback(async (username: string, email: string, password: string) => {
    const u = await api.register(username, email, password);
    setUser(u);
    return u;
  }, []);

  const logout = useCallback(async () => {
    await api.logout().catch(() => undefined);
    setUser(null);
  }, []);

  const setSignedIn = useCallback((u: User) => setUser(u), []);

  const value = useMemo(
    () => ({ user, loading, login, register, logout, setSignedIn }),
    [user, loading, login, register, logout, setSignedIn],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}

/** Only allow redirects back into this site (blocks "?next=https://evil.example"). */
export function safeNext(next: string | null | undefined): string {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
}
