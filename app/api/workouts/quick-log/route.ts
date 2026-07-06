import { withUser, HttpError } from "@/lib/server/http";
import { t, exec } from "@/lib/server/supabaseAdmin";

export const dynamic = "force-dynamic";

// NEW FEATURE: open any exercise and directly log it.
// Ensures a freestyle "Quick Log" session for today (no program), appends the
// chosen exercise if missing, and returns the workout so the UI can jump into it.
export const POST = withUser(async ({ req, user }) => {
  const uid = user.id;
  const payload = await req.json();
  const exResult = await exec<any[]>(t("exercises").select("*").eq("id", payload.exercise_id).limit(1));
  if (!exResult || !exResult.length) throw new HttpError(404, "Exercise not found");
  const ex = exResult[0];

  const dayStart = new Date();
  dayStart.setUTCHours(0, 0, 0, 0);
  const dayEnd = new Date();
  dayEnd.setUTCHours(23, 59, 59, 999);

  // Look for an existing freestyle session today (freestyle == no program_id).
  const existing = await exec<any[]>(
    t("workouts").select("*").eq("user_id", uid).is("program_id", null)
      .in("status", ["scheduled", "in_progress"])
      .gte("scheduled_date", dayStart.toISOString()).lte("scheduled_date", dayEnd.toISOString())
      .order("scheduled_date", { ascending: false }).limit(1)
  );

  const newWe = () => ({
    id: crypto.randomUUID(),
    exercise_id: ex.id,
    exercise_name: ex.name,
    order_index: 0,
    target_sets: payload.target_sets ?? 3,
    rep_range: payload.rep_range ?? [8, 12],
    rest_seconds: 120,
    notes: "",
    is_deload: false,
  });

  if (existing && existing.length) {
    const w = existing[0];
    const exercises = [...(w.exercises || [])];
    if (!exercises.some((e: any) => e.exercise_id === ex.id)) {
      exercises.push({ ...newWe(), order_index: exercises.length });
      await exec(t("workouts").update({ exercises }).eq("id", w.id).eq("user_id", uid));
      w.exercises = exercises;
    }
    return { workout: w };
  }

  const now = new Date();
  const workout: any = {
    id: crypto.randomUUID(),
    user_id: uid,
    program_id: null,
    name: "Quick Log",
    scheduled_date: now.toISOString(),
    week_index: 0,
    day_index: 0,
    is_deload: false,
    status: "in_progress",
    exercises: [newWe()],
    started_at: now.toISOString(),
    completed_at: null,
    duration_seconds: 0,
    created_at: now.toISOString(),
  };
  await exec(t("workouts").insert(workout));
  return { workout };
});
