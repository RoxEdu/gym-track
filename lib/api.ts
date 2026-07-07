import axios from "axios";
import { supabase } from "./supabase";
import { enqueueSet, flushQueue } from "./offlineQueue";

// The backend now lives in this same Next.js app under /api — no external URL.
export const API = "/api";

// Hard timeout so a request can never hang the UI. On flaky mobile networks a
// pending fetch would otherwise sit for the browser's ~1-2 min network timeout,
// which is exactly what left the PWA stuck on the loading screen.
export const api = axios.create({ baseURL: API, timeout: 15000 });

// Remember the last good access token. supabase.auth.getSession() can occasionally
// stall in standalone PWAs (Web Locks contention during token refresh); if it does,
// we fall back to this cached token instead of blocking the request indefinitely.
let lastAccessToken: string | null = null;

function raceTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error("auth-timeout")), ms)),
  ]);
}

api.interceptors.request.use(async (config) => {
  let token = lastAccessToken;
  try {
    const { data: { session } } = await raceTimeout(supabase.auth.getSession(), 3000);
    if (session?.access_token) {
      token = session.access_token;
      lastAccessToken = token;
    }
  } catch {
    // getSession stalled — proceed with the last known token rather than hang.
  }
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (r) => r,
  (err) => Promise.reject(err)
);

/** Wrapper around api.post that, for /sets only, queues offline if network fails.
 * Returns a synthetic response immediately so the UI can update optimistically. */
export async function logSetWithQueue(payload: any) {
  try {
    const r = await api.post("/sets", payload);
    return { data: r.data, queued: false };
  } catch (e: any) {
    if (!navigator.onLine || (e?.message && /Network|timeout|ECONNRESET/i.test(e.message))) {
      await enqueueSet(payload);
      const local = {
        ...payload,
        id: `local-${Date.now()}`,
        e1rm: payload.weight * (1 + (payload.reps + (payload.rir || 0)) / 30),
        performed_at: new Date().toISOString(),
        completed: true,
        _offline: true,
      };
      return { data: local, queued: true };
    }
    throw e;
  }
}

// Auto-flush on reconnect
if (typeof window !== "undefined") {
  window.addEventListener("online", () => {
    flushQueue((path: string, body: any) => api.post(path, body));
  });
}
