import axios from "axios";
import { supabase } from "./supabase";
import { enqueueSet, flushQueue } from "./offlineQueue";

// The backend now lives in this same Next.js app under /api — no external URL.
export const API = "/api";

export const api = axios.create({ baseURL: API });

api.interceptors.request.use(async (config) => {
  const { data: { session } } = await supabase.auth.getSession();
  if (session?.access_token) {
    config.headers.Authorization = `Bearer ${session.access_token}`;
  }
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
