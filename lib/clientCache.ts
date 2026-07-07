"use client";

import { useEffect, useState } from "react";
import { api } from "./api";

// Tiny stale-while-revalidate cache for GET requests. Returns any previously
// cached value instantly (from memory, or localStorage on a cold relaunch) and
// revalidates in the background — so returning to a tab renders immediately
// instead of blocking on a network round-trip.
const mem = new Map<string, any>();
const NS = "gt.cache.";

function readLS(key: string): any {
  try {
    const v = typeof window !== "undefined" ? localStorage.getItem(NS + key) : null;
    return v ? JSON.parse(v) : undefined;
  } catch {
    return undefined;
  }
}

function writeLS(key: string, val: any) {
  try {
    localStorage.setItem(NS + key, JSON.stringify(val));
  } catch {
    /* ignore quota / privacy-mode errors */
  }
}

export function readCache(key: string): any {
  if (mem.has(key)) return mem.get(key);
  const v = readLS(key);
  if (v !== undefined) mem.set(key, v);
  return v;
}

export function writeCache(key: string, val: any) {
  mem.set(key, val);
  writeLS(key, val);
}

/**
 * Stale-while-revalidate GET.
 * - `data` is seeded synchronously from cache (instant on revisit / relaunch).
 * - `loading` is only true on the very first fetch with no cached value.
 * These pages render client-side (under ProtectedRoute), so reading localStorage
 * during init is safe and never causes a hydration mismatch.
 */
export function useCachedApi<T = any>(cacheKey: string, url: string, params?: any) {
  const [data, setData] = useState<T | undefined>(() => readCache(cacheKey));
  const [loading, setLoading] = useState(readCache(cacheKey) === undefined);
  const [error, setError] = useState<any>(null);

  const paramKey = params ? JSON.stringify(params) : "";
  useEffect(() => {
    let cancelled = false;
    const cached = readCache(cacheKey);
    if (cached !== undefined) {
      setData(cached);
      setLoading(false);
    }
    api
      .get(url, params ? { params } : undefined)
      .then((r) => {
        if (cancelled) return;
        writeCache(cacheKey, r.data);
        setData(r.data);
        setLoading(false);
        setError(null);
      })
      .catch((e) => {
        if (cancelled) return;
        setLoading(false);
        // Keep showing cached data if we have it; only surface error otherwise.
        if (readCache(cacheKey) === undefined) setError(e);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cacheKey, url, paramKey]);

  return { data, loading, error, setData, mutate: setData };
}
