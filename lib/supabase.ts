import { createClient } from "@supabase/supabase-js";

// Same env var names as the original React app — mapped into the browser bundle
// via next.config.js `env`, so the values you already set in Vercel keep working.
// Fallback placeholders keep the client from throwing during the build/prerender
// step when env vars aren't inlined yet. Real values are present at runtime.
const SUPABASE_URL = process.env.REACT_APP_SUPABASE_URL || "https://placeholder.supabase.co";
const SUPABASE_ANON_KEY = process.env.REACT_APP_SUPABASE_ANON_KEY || "placeholder-anon-key";

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
