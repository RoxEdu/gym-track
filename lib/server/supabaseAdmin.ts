import { createClient, SupabaseClient } from "@supabase/supabase-js";

// Same env var names the FastAPI backend used. URL falls back to the public one
// (same project) so you only strictly need SUPABASE_SERVICE_KEY set on the server.
const SUPABASE_URL =
  process.env.SUPABASE_PROJECT_URL ||
  process.env.REACT_APP_SUPABASE_URL ||
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  "";
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY || "";

let _client: SupabaseClient | null = null;

export function sb(): SupabaseClient {
  if (!_client) {
    _client = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  }
  return _client;
}

// Convenience table accessor mirroring the Python `_t(table)` helper.
export function t(table: string) {
  return sb().from(table);
}

// Await a Supabase query builder, throwing on error, returning `.data`.
export async function exec<T = any>(builder: any): Promise<T> {
  const { data, error } = await builder;
  if (error) throw new Error(error.message || String(error));
  return data as T;
}

// Same but also return the `count` (for count: "exact" queries).
export async function execCount(builder: any): Promise<{ data: any[]; count: number }> {
  const { data, error, count } = await builder;
  if (error) throw new Error(error.message || String(error));
  return { data: data || [], count: count || 0 };
}
