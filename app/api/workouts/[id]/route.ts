import { withUser, HttpError } from "@/lib/server/http";
import { t, exec } from "@/lib/server/supabaseAdmin";

export const dynamic = "force-dynamic";

export const GET = withUser(async ({ user, params }) => {
  const uid = user.id;
  const workoutId = params.id;
  const wResult = await exec<any[]>(t("workouts").select("*").eq("id", workoutId).eq("user_id", uid).limit(1));
  if (!wResult || !wResult.length) throw new HttpError(404, "Not found");
  const sets = await exec<any[]>(t("workout_sets").select("*").eq("workout_id", workoutId).limit(500));
  return { workout: wResult[0], sets };
});
