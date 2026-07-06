import { withUser, HttpError } from "@/lib/server/http";
import { t, exec } from "@/lib/server/supabaseAdmin";

export const dynamic = "force-dynamic";

export const DELETE = withUser(async ({ user, params }) => {
  const uid = user.id;
  const workoutId = params.id;
  const weId = params.weid;
  const wResult = await exec<any[]>(t("workouts").select("exercises").eq("id", workoutId).eq("user_id", uid).limit(1));
  if (!wResult || !wResult.length) throw new HttpError(404, "Not found");
  const exercises = (wResult[0].exercises || []).filter((e: any) => e.id !== weId);
  await exec(t("workouts").update({ exercises }).eq("id", workoutId).eq("user_id", uid));
  return { ok: true };
});
