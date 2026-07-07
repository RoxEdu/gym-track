import { withUser } from "@/lib/server/http";
import { t, exec, execSetWrite } from "@/lib/server/supabaseAdmin";
import { computeOneRepMax } from "@/lib/server/services";

export const dynamic = "force-dynamic";

export const POST = withUser(async ({ req, user }) => {
  const uid = user.id;
  const payload = await req.json();
  const setId = crypto.randomUUID();
  const now = new Date().toISOString();
  const e1rm = computeOneRepMax(payload.weight || 0, payload.reps || 0, payload.rir || 0);

  const doc: any = {
    id: setId,
    user_id: uid,
    workout_id: payload.workout_id,
    workout_exercise_id: payload.workout_exercise_id,
    exercise_id: payload.exercise_id,
    set_index: payload.set_index,
    weight: payload.weight ?? 0.0,
    reps: payload.reps ?? 0,
    // Reps completed but not in perfect form — feeds the recovery/fatigue model.
    sloppy_reps: payload.sloppy_reps ?? 0,
    rir: payload.rir ?? 0,
    seconds: payload.seconds ?? null,
    is_unilateral: payload.is_unilateral ?? false,
    set_type: payload.set_type ?? "normal",
    parent_set_id: payload.parent_set_id ?? null,
    completed: payload.completed ?? true,
    e1rm,
    performed_at: now,
  };
  await execSetWrite(doc, (row) => t("workout_sets").insert(row));

  const exId = payload.exercise_id;
  const prResult = await exec<any[]>(t("personal_records").select("*").eq("user_id", uid).eq("exercise_id", exId).limit(1));
  const existingPr = prResult && prResult.length ? prResult[0] : null;
  if (!existingPr || e1rm > (existingPr.e1rm || 0)) {
    const exResult = await exec<any[]>(t("exercises").select("name").eq("id", exId).limit(1));
    const exName = exResult && exResult.length ? exResult[0].name : "Exercise";
    const pr = {
      id: crypto.randomUUID(),
      user_id: uid,
      exercise_id: exId,
      exercise_name: exName,
      weight: payload.weight,
      reps: payload.reps,
      rir: payload.rir,
      e1rm,
      set_id: setId,
      created_at: now,
    };
    if (existingPr) {
      await exec(t("personal_records").update(pr).eq("user_id", uid).eq("exercise_id", exId));
    } else {
      await exec(t("personal_records").insert(pr));
    }
  }
  return doc;
});
