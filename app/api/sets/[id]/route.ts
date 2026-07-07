import { withUser } from "@/lib/server/http";
import { t, exec, execSetWrite } from "@/lib/server/supabaseAdmin";
import { computeOneRepMax } from "@/lib/server/services";

export const dynamic = "force-dynamic";

export const DELETE = withUser(async ({ user, params }) => {
  const uid = user.id;
  await exec(t("workout_sets").delete().eq("id", params.id).eq("user_id", uid));
  return { ok: true };
});

const ALLOWED = new Set(["weight", "reps", "rir", "set_type", "completed", "sloppy_reps"]);

export const PUT = withUser(async ({ req, user, params }) => {
  const uid = user.id;
  const sid = params.id;
  const payload = await req.json();
  const allowed: any = {};
  for (const [k, v] of Object.entries(payload)) if (ALLOWED.has(k)) allowed[k] = v;
  if ("weight" in allowed && "reps" in allowed) {
    allowed.e1rm = computeOneRepMax(allowed.weight, allowed.reps, allowed.rir ?? 0);
  }
  await execSetWrite(allowed, (row) => t("workout_sets").update(row).eq("id", sid).eq("user_id", uid));
  const result = await exec<any[]>(t("workout_sets").select("*").eq("id", sid).limit(1));
  return result && result.length ? result[0] : {};
});
