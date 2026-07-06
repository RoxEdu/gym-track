import { withUser, HttpError } from "@/lib/server/http";
import { t, exec } from "@/lib/server/supabaseAdmin";

export const dynamic = "force-dynamic";

export const POST = withUser(async ({ req, user, params }) => {
  const uid = user.id;
  const workoutId = params.id;
  const payload = await req.json();

  const wResult = await exec<any[]>(t("workouts").select("exercises").eq("id", workoutId).eq("user_id", uid).limit(1));
  if (!wResult || !wResult.length) throw new HttpError(404, "Not found");
  const exResult = await exec<any[]>(t("exercises").select("*").eq("id", payload.exercise_id).limit(1));
  if (!exResult || !exResult.length) throw new HttpError(404, "Exercise not found");
  const ex = exResult[0];

  const exercises = [...(wResult[0].exercises || [])];
  const newWe = {
    id: crypto.randomUUID(),
    exercise_id: ex.id,
    exercise_name: ex.name,
    order_index: exercises.length,
    target_sets: payload.target_sets ?? 3,
    rep_range: payload.rep_range ?? [8, 12],
    rest_seconds: 120,
    notes: "",
    is_deload: false,
  };
  exercises.push(newWe);
  await exec(t("workouts").update({ exercises }).eq("id", workoutId).eq("user_id", uid));
  return { workout_exercise: newWe };
});
