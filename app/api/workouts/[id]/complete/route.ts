import { withUser, HttpError } from "@/lib/server/http";
import { t, exec } from "@/lib/server/supabaseAdmin";

export const dynamic = "force-dynamic";

export const POST = withUser(async ({ user, params }) => {
  const uid = user.id;
  const workoutId = params.id;
  const now = new Date();

  const wResult = await exec<any[]>(t("workouts").select("*").eq("id", workoutId).eq("user_id", uid).limit(1));
  if (!wResult || !wResult.length) throw new HttpError(404, "Not found");
  const w = wResult[0];

  let duration = 0;
  if (w.started_at) {
    const st = new Date(w.started_at);
    duration = Math.floor((now.getTime() - st.getTime()) / 1000);
  }

  await exec(
    t("workouts").update({ status: "completed", completed_at: now.toISOString(), duration_seconds: duration }).eq("id", workoutId)
  );

  const sets = await exec<any[]>(t("workout_sets").select("*").eq("workout_id", workoutId).eq("completed", true).limit(500));
  const exercises = await exec<any[]>(t("exercises").select("*").limit(500));
  const exById: Record<string, any> = {};
  for (const e of exercises) exById[e.id] = e;

  const contribs: Record<string, number> = {};
  for (const s of sets) {
    const ex = exById[s.exercise_id];
    if (!ex) continue;
    // Sloppy reps (completed but out of perfect form) add junk fatigue: each one
    // scales that set's stimulus up, so recovery for the worked subgroups dips
    // further and the recommendation engine deloads sooner.
    const sloppy = Math.max(0, Number(s.sloppy_reps) || 0);
    const fatigueMult = 1 + sloppy * 0.15;
    for (const [sg, wv] of Object.entries(ex.subgroups || {})) {
      contribs[sg] = (contribs[sg] || 0) + (wv as number) * fatigueMult;
    }
  }

  if (Object.keys(contribs).length) {
    await exec(
      t("stimulus_events").insert({
        id: crypto.randomUUID(),
        user_id: uid,
        workout_id: workoutId,
        contributions: contribs,
        created_at: now.toISOString(),
      })
    );
  }

  return { ok: true, duration_seconds: duration };
});
