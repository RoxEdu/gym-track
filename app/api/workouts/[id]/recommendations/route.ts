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
  const exerciseIds: string[] = (w.exercises || []).map((we: any) => we.exercise_id);

  // Previously this looped per-exercise with two sequential queries each (N+1).
  // Fetch stimulus + all exercise rows + all set history in parallel instead.
  const [stim, exRows, allHistory] = await Promise.all([
    exec<any[]>(t("stimulus_events").select("*").eq("user_id", uid).gte("created_at", weekAgo).limit(200)),
    exerciseIds.length
      ? exec<any[]>(t("exercises").select("*").in("id", exerciseIds))
      : Promise.resolve([] as any[]),
    exerciseIds.length
      ? exec<any[]>(
          t("workout_sets").select("*").eq("user_id", uid).in("exercise_id", exerciseIds)
            .eq("completed", true).neq("set_type", "warmup")
            .order("performed_at", { ascending: false }).limit(30 * exerciseIds.length)
        )
      : Promise.resolve([] as any[]),
  ]);
  const recovery = computeRecoveryScore(stim);

  const exById: Record<string, any> = {};
  for (const e of exRows) exById[e.id] = e;
  const historyByEx: Record<string, any[]> = {};
  for (const s of allHistory) (historyByEx[s.exercise_id] ||= []).push(s);

  const recs: Record<string, any> = {};
  const readiness: Record<string, number> = {};
  const plateauExercises: string[] = [];

  for (const we of w.exercises || []) {
    const ex = exById[we.exercise_id];
    if (!ex) continue;
    const history = (historyByEx[we.exercise_id] || []).slice(0, 30);
    const rec = recommendNextSet(ex, history, we.rep_range || [8, 12], user, recovery);
    recs[we.id] = rec;
    const primary = Object.keys(ex.subgroups || {}).slice(0, 2);
    readiness[we.id] = primary.length ? primary.reduce((a, sg) => a + (recovery[sg] ?? 1.0), 0) / Math.max(1, primary.length) : 1.0;
    if (detectPlateauE1rm(history)) plateauExercises.push(we.id);
  }

  return { recommendations: recs, readiness, plateau_exercise_ids: plateauExercises };
});
