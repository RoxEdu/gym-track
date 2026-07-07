"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { supabase } from "./supabase";
import { api } from "./api";

const AuthCtx = createContext<any>(null);

// Last known profile, cached so relaunching the installed PWA renders the real UI
// instantly instead of blocking on a network round-trip. Contains no secrets
// (just the profile row), and is cleared on logout / when the session is gone.
const PROFILE_CACHE_KEY = "gymtrack.profile.v1";

function readCachedProfile(): any {
  try {
    const raw = typeof window !== "undefined" ? localStorage.getItem(PROFILE_CACHE_KEY) : null;
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeCachedProfile(user: any) {
  try {
    if (user) localStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify(user));
    else localStorage.removeItem(PROFILE_CACHE_KEY);
  } catch {
    /* ignore quota / privacy-mode errors */
  }
}

function raceTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error("timeout")), ms)),
  ]);
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const loadProfile = async (session: any) => {
    if (!session) {
      writeCachedProfile(null);
      setUser(null);
      return;
    }
    try {
      const r = await api.get("/auth/me");
      setUser(r.data);
      writeCachedProfile(r.data);
    } catch {
      // Revalidation failed (offline / slow) — keep whatever we already have.
    }
  };

  useEffect(() => {
    let cancelled = false;

    // 1) Optimistic: if we have a cached profile, render the real UI immediately
    //    and revalidate in the background. This is what makes launch feel instant.
    const cached = readCachedProfile();
    if (cached) {
      setUser(cached);
      setLoading(false);
    }

    // 2) Failsafe: never sit on the loading screen longer than this, even if
    //    every network call hangs. Without a cache we still bail out quickly.
    const failsafe = setTimeout(() => {
      if (!cancelled) setLoading(false);
    }, cached ? 0 : 4000);

    (async () => {
      try {
        const { data: { session } } = await raceTimeout(supabase.auth.getSession(), 4000);
        if (cancelled) return;
        if (!session) {
          // Genuinely signed out — drop any stale cached profile.
          writeCachedProfile(null);
          setUser(null);
        } else {
          try {
            const r = await raceTimeout(api.get("/auth/me"), 8000);
            if (cancelled) return;
            setUser(r.data);
            writeCachedProfile(r.data);
          } catch {
            if (!cancelled && !cached) setUser(null);
          }
        }
      } catch {
        // getSession stalled/timed out: trust the cache if we have one.
        if (!cancelled && !cached) setUser(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      loadProfile(session);
    });

    return () => {
      cancelled = true;
      clearTimeout(failsafe);
      subscription.unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const refresh = async () => {
    const { data: { session } } = await supabase.auth.getSession();
    await loadProfile(session);
  };

  const logout = async () => {
    writeCachedProfile(null);
    await supabase.auth.signOut();
    setUser(null);
    window.location.href = "/login";
  };

  return (
    <AuthCtx.Provider value={{ user, loading, setUser, logout, refresh }}>
      {children}
    </AuthCtx.Provider>
  );
}

export const useAuth = () => useContext(AuthCtx);
