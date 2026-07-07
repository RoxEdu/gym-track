import { withUser, HttpError } from "@/lib/server/http";
import { t, exec } from "@/lib/server/supabaseAdmin";
import { ensureSeeded } from "@/lib/server/seedRuntime";

export const dynamic = "force-dynamic";

// Rank alternative exercises that train the same muscles as `original`. Prefer
// same category + movement pattern; then rank by how many muscle subgroups they
// share. Falls back to same-category, muscle-overlapping picks when the strict
// pattern match is too thin so we can always offer a couple of choices.
function rankAlternatives(original: any, exercisesDb: any[]): any[] {
  const originalSubgroups = new Set(Object.keys(original.subgroups || {}));
  const overlap = (cand: any) =>
    Object.keys(cand.subgroups || {}).filter((s) => originalSubgroups.has(s)).length;

  let candidates = exercisesDb.filter(
    (e) => e.id !== original.id && e.category === original.category && e.movement === original.movement
  );
  if (candidates.length < 3 && original.category) {
    const extra = exercisesDb.filter(
      (e) =>
        e.id !== original.id &&
        e.category === original.category &&
        overlap(e) > 0 &&
        !candidates.some((c) => c.id === e.id)
    );
    candidates = [...candidates, ...extra];
  }
  candidates.sort((a, b) => {
    const d = overlap(b) - overlap(a);
    return d !== 0 ? d : String(a.name).localeCompare(String(b.name));
  });
  return candidates;
}

// GET → up to 3 equivalent exercises the athlete can swap the current one for.
export const GET = withUser(async ({ user, params }) => {
  await ensureSeeded();
  const uid = user.id;
  const { id: workoutId, weid } = params;

  const wResult = await exec<any[]>(
    t("workouts").select("exercises").eq("id", workoutId).eq("user_id", uid).limit(1)
  );
  if (!wResult || !wResult.length) throw new HttpError(404, "Not found");
  const we = (wResult[0].exercises || []).find((e: any) => e.id === weid);
  if (!we) throw new HttpError(404, "Exercise not in workout");

  const exercisesDb = await exec<any[]>(t("exercises").select("*").limit(500));
  const original = exercisesDb.find((e) => e.id === we.exercise_id) || { id: we.exercise_id };
  const options = rankAlternatives(original, exercisesDb)
    .slice(0, 3)
    .map((e) => ({
      id: e.id,
      name: e.name,
      category: e.category,
      equipment: e.equipment,
      movement: e.movement,
    }));

  return { current: { id: we.exercise_id, name: we.exercise_name }, options };
});

// POST { exercise_id } → replace the exercise in place, keeping the same slot
// (target sets, rep range, rest). Previously logged sets keep their own
// exercise_id, so history stays intact; new sets log against the new exercise.
export const POST = withUser(async ({ req, user, params }) => {
  const uid = user.id;
  const { id: workoutId, weid } = params;
  const { exercise_id } = await req.json();
  if (!exercise_id) throw new HttpError(400, "exercise_id required");

  const wResult = await exec<any[]>(
    t("workouts").select("exercises").eq("id", workoutId).eq("user_id", uid).limit(1)
  );
  if (!wResult || !wResult.length) throw new HttpError(404, "Not found");

  const exResult = await exec<any[]>(t("exercises").select("*").eq("id", exercise_id).limit(1));
  if (!exResult || !exResult.length) throw new HttpError(404, "Exercise not found");
  const newEx = exResult[0];

  let updatedWe: any = null;
  const exercises = (wResult[0].exercises || []).map((e: any) => {
    if (e.id !== weid) return e;
    updatedWe = { ...e, exercise_id: newEx.id, exercise_name: newEx.name };
    return updatedWe;
  });
  if (!updatedWe) throw new HttpError(404, "Exercise not in workout");

  await exec(t("workouts").update({ exercises }).eq("id", workoutId).eq("user_id", uid));
  return { workout_exercise: updatedWe };
});
