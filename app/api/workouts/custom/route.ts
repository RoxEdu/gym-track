import { withUser, HttpError } from "@/lib/server/http";
import { t, exec } from "@/lib/server/supabaseAdmin";

export const dynamic = "force-dynamic";

// NEW FEATURE: create a custom workout from hand-picked exercises.
// Stored as a freestyle workout (no program_id) scheduled for today.
export const POST = withUser(async ({ req, user }) => {
  const uid = user.id;
  const payload = await req.json();
  const items: any[] = payload.exercises || [];
  if (!items.length) throw new HttpError(400, "Add at least one exercise");

  const ids = items.map((i) => i.exercise_id);
  const exs = await exec<any[]>(t("exercises").select("*").in("id", ids));
  const exById: Record<string, any> = {};
  for (const e of exs) exById[e.id] = e;

  const exercises = items
    .filter((i) => exById[i.exercise_id])
    .map((i, idx) => {
      const ex = exById[i.exercise_id];
      return {
        id: crypto.randomUUID(),
        exercise_id: ex.id,
        exercise_name: ex.name,
        order_index: idx,
        target_sets: i.target_sets ?? 3,
        rep_range: i.rep_range ?? [8, 12],
        rest_seconds: i.rest_seconds ?? 120,
        notes: "",
        is_deload: false,
      };
    });
  if (!exercises.length) throw new HttpError(400, "None of the exercises were found");

  const now = new Date();
  const workout: any = {
    id: crypto.randomUUID(),
    user_id: uid,
    program_id: null,
    name: (payload.name || "Custom Workout").trim() || "Custom Workout",
    scheduled_date: now.toISOString(),
    week_index: 0,
    day_index: 0,
    is_deload: false,
    status: "scheduled",
    exercises,
    started_at: null,
    completed_at: null,
    duration_seconds: 0,
    created_at: now.toISOString(),
  };
  await exec(t("workouts").insert(workout));
  return { workout };
});
