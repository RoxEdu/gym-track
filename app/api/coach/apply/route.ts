import { withUser, HttpError } from "@/lib/server/http";
import { t, exec } from "@/lib/server/supabaseAdmin";

export const dynamic = "force-dynamic";

export const POST = withUser(async ({ req, user }) => {
  const uid = user.id;
  const body = await req.json();
  const atype = body.type;
  const data = body.payload || {};

  if (atype === "reschedule_week") {
    const originalIds: string[] = data.original_ids || [];
    const newWorkouts: any[] = data.new_workouts || [];
    if (!newWorkouts.length) throw new HttpError(400, "No new workouts provided");
    if (originalIds.length) {
      await exec(t("workouts").delete().in("id", originalIds).eq("user_id", uid));
    }
    const toInsert = newWorkouts.map((w) => {
      const nw: any = {};
      for (const [k, v] of Object.entries(w)) if (!k.startsWith("_")) nw[k] = v;
      nw.id = crypto.randomUUID();
      nw.user_id = uid;
      nw.status = "scheduled";
      return nw;
    });
    await exec(t("workouts").insert(toInsert));
    return { ok: true, message: `Rescheduled ${toInsert.length} session(s) for this week.` };
  }

  if (atype === "remove_exercises") {
    const removals: any[] = data.removals || [];
    if (!removals.length) return { ok: true, message: "Nothing to remove." };
    const byWorkout: Record<string, string[]> = {};
    for (const r of removals) (byWorkout[r.workout_id] = byWorkout[r.workout_id] || []).push(r.exercise_id);
    for (const [wid, exIds] of Object.entries(byWorkout)) {
      const wR = await exec<any[]>(t("workouts").select("exercises").eq("id", wid).eq("user_id", uid).limit(1));
      if (!wR || !wR.length) continue;
      const filtered = (wR[0].exercises || []).filter((e: any) => !exIds.includes(e.exercise_id));
      await exec(t("workouts").update({ exercises: filtered }).eq("id", wid).eq("user_id", uid));
    }
    return { ok: true, message: `Removed ${removals.length} exercise(s) from upcoming workouts.` };
  }

  if (atype === "add_volume") {
    const additions: any[] = data.additions || [];
    const extraSets = parseInt(data.extra_sets) || 2;
    if (!additions.length) return { ok: true, message: "Nothing to update." };
    const namesByWid: Record<string, Set<string>> = {};
    for (const a of additions) (namesByWid[a.workout_id] = namesByWid[a.workout_id] || new Set()).add(a.exercise_name);
    for (const [wid, names] of Object.entries(namesByWid)) {
      const wR = await exec<any[]>(t("workouts").select("exercises").eq("id", wid).eq("user_id", uid).limit(1));
      if (!wR || !wR.length) continue;
      const updated = (wR[0].exercises || []).map((ex: any) => {
        if (names.has(ex.exercise_name)) return { ...ex, target_sets: (ex.target_sets || 3) + extraSets };
        return ex;
      });
      await exec(t("workouts").update({ exercises: updated }).eq("id", wid).eq("user_id", uid));
    }
    return { ok: true, message: `Added ${extraSets} set(s) to targeted exercises in upcoming workouts.` };
  }

  if (atype === "replace_exercise") {
    const swaps: any[] = data.swaps || [];
    if (!swaps.length) return { ok: true, message: "Nothing to swap." };
    const byWorkout: Record<string, any[]> = {};
    for (const s of swaps) (byWorkout[s.workout_id] = byWorkout[s.workout_id] || []).push(s);
    for (const [wid, swapList] of Object.entries(byWorkout)) {
      const wR = await exec<any[]>(t("workouts").select("exercises").eq("id", wid).eq("user_id", uid).limit(1));
      if (!wR || !wR.length) continue;
      const wexIdMap: Record<string, any> = {};
      const fromExMap: Record<string, any> = {};
      for (const s of swapList) {
        if (s.workout_exercise_id) wexIdMap[s.workout_exercise_id] = s;
        fromExMap[s.from_exercise_id] = s;
      }
      const updated = (wR[0].exercises || []).map((ex: any) => {
        const swap = wexIdMap[ex.id] || fromExMap[ex.exercise_id];
        if (swap) return { ...ex, exercise_id: swap.to_exercise_id, exercise_name: swap.to_exercise_name };
        return ex;
      });
      await exec(t("workouts").update({ exercises: updated }).eq("id", wid).eq("user_id", uid));
    }
    const first = swaps[0];
    return { ok: true, message: `Swapped ${first.from_exercise_name} → ${first.to_exercise_name} in ${Object.keys(byWorkout).length} session(s).` };
  }

  throw new HttpError(400, `Unknown action type: ${atype}`);
});
