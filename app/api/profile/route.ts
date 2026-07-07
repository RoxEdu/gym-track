import { withUser, invalidateUserCache } from "@/lib/server/http";
import { t, exec } from "@/lib/server/supabaseAdmin";

export const dynamic = "force-dynamic";

const ALLOWED = new Set(["name", "units", "theme", "weight_kg", "height_cm", "goal", "days_per_week", "equipment", "experience"]);

export const PUT = withUser(async ({ req, user }) => {
  const payload = await req.json();
  const uid = user.id;
  const allowed: any = {};
  for (const [k, v] of Object.entries(payload)) if (ALLOWED.has(k)) allowed[k] = v;
  if (Object.keys(allowed).length) {
    await exec(t("profiles").update(allowed).eq("id", uid));
    invalidateUserCache(uid);
  }
  const result = await exec<any[]>(t("profiles").select("*").eq("id", uid).limit(1));
  const updated = result && result.length ? result[0] : user;
  updated.user_id = updated.id;
  return updated;
});
