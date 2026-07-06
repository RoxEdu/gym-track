import { withUser, HttpError } from "@/lib/server/http";
import { t, exec } from "@/lib/server/supabaseAdmin";
import { recommendNextSet, detectPlateauE1rm, computeRecoveryScore } from "@/lib/server/services";

export const dynamic = "force-dynamic";

export const GET = withUser(async ({ user, params }) => {
  const uid = user.id;
  const workoutId = params.id;
  const wResult = await exec<any[]>(t("workouts").select("*").eq("id", workoutId).eq("user_id", uid).limit(1));
  if (!wResult || !wResult.length) throw new HttpError(404, "Not found");
  const w = wResult[0];

  const weekAgo = new Date(Date.now() - 4 * 86400000).toISOString();
  const stim = await exec<any[]>(t("stimulus_events").select("*").eq("user_id", uid).gte("created_at", weekAgo).limit(200));
  const recovery = computeRecoveryScore(stim);

  const recs: Record<string, any> = {};
  const readiness: Record<string, number> = {};
  const plateauExercises: string[] = [];

  for (const we of w.exercises || []) {
    const exId = we.exercise_id;
    const exResult = await exec<any[]>(t("exercises").select("*").eq("id", exId).limit(1));
    if (!exResult || !exResult.length) continue;
    const ex = exResult[0];
    const history = await exec<any[]>(
      t("workout_sets").select("*").eq("user_id", uid).eq("exercise_id", exId)
        .eq("completed", true).neq("set_type", "warmup").order("performed_at", { ascending: false }).limit(30)
    );
    const rec = recommendNextSet(ex, history, we.rep_range || [8, 12], user, recovery);
    recs[we.id] = rec;
    const primary = Object.keys(ex.subgroups || {}).slice(0, 2);
    readiness[we.id] = primary.length ? primary.reduce((a, sg) => a + (recovery[sg] ?? 1.0), 0) / Math.max(1, primary.length) : 1.0;
    if (detectPlateauE1rm(history)) plateauExercises.push(we.id);
  }

  return { recommendations: recs, readiness, plateau_exercise_ids: plateauExercises };
});
