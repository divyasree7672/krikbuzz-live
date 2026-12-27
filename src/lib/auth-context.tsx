"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { api, clearSession, getCachedUser, getToken, setSession } from "@/lib/api";
import type { PublicUser } from "@/lib/types";

type AuthValue = {
  user: PublicUser | null;
  token: string | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<PublicUser>;
  signup: (username: string, email: string, password: string) => Promise<PublicUser>;
  logout: () => Promise<void>;
  isAdmin: boolean;
};

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const cachedToken = getToken();
    const cachedUser = getCachedUser();
    setToken(cachedToken);
    setUser(cachedUser);
    if (cachedToken && cachedUser) {
      // refresh the profile from the server so a revoked/changed role is picked up
      api
        .me()
        .then((me) => {
          if (me.user) {
            setUser(me.user);
            setSession(cachedToken, me.user);
          } else {
            clearSession();
            setUser(null);
            setToken(null);
          }
        })
        .catch(() => {
          clearSession();
          setUser(null);
          setToken(null);
        })
        .finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    const res = await api.login({ username, password });
    setSession(res.token, res.user);
    setToken(res.token);
    setUser(res.user);
    return res.user;
  }, []);

  const signup = useCallback(async (username: string, email: string, password: string) => {
    const res = await api.signup({ username, email, password });
    setSession(res.token, res.user);
    setToken(res.token);
    setUser(res.user);
    return res.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      /* stateless JWT — local clear is enough */
    }
    clearSession();
    setToken(null);
    setUser(null);
  }, []);

  const value = useMemo<AuthValue>(
    () => ({ user, token, loading, login, signup, logout, isAdmin: user?.role === "admin" }),
    [user, token, loading, login, signup, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
