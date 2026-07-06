import { withUser, HttpError } from "@/lib/server/http";
import { t, exec } from "@/lib/server/supabaseAdmin";
import {
  previewRescheduleWeek, previewRemoveExercises, previewAddVolume, previewReplaceExercise,
} from "@/lib/server/services";

export const dynamic = "force-dynamic";

export const POST = withUser(async ({ req, user }) => {
  const uid = user.id;
  const pid = user.active_program_id;
  const payload = await req.json();
  const atype = payload.type;

  if (!pid) {
    return {
      type: "no_program",
      summary: "I can't modify a plan that doesn't exist yet. Set up a program first (Today tab → start your program), then ask me again and I'll have something to work with.",
      cta_label: "Go to Today",
      cta_path: "/today",
    };
  }

  let weekPlanned: any[] = [];
  try {
    const now = new Date();
    const weekday = (now.getUTCDay() + 6) % 7;
    const weekStartStr = new Date(now.getTime() - weekday * 86400000).toISOString().slice(0, 10);
    const weekEndStr = new Date(now.getTime() + (7 - weekday) * 86400000).toISOString().slice(0, 10);
    const weekR = await exec<any[]>(
      t("workouts").select("id,name,status,scheduled_date,exercises").eq("user_id", uid).eq("program_id", pid)
        .gte("scheduled_date", weekStartStr).lte("scheduled_date", weekEndStr).order("scheduled_date")
    );
    weekPlanned = (weekR || []).filter((w) => ["scheduled", "in_progress"].includes(w.status));
  } catch (e) {
    console.warn("Preview week fetch failed", e);
  }

  if (atype === "reschedule_week") {
    return { type: atype, ...previewRescheduleWeek(weekPlanned, parseInt(payload.days) || 3) };
  } else if (atype === "remove_exercises") {
    const exsDb = await exec<any[]>(t("exercises").select("*").limit(500));
    return { type: atype, ...previewRemoveExercises(weekPlanned, payload.muscle_groups || [], exsDb) };
  } else if (atype === "add_volume") {
    const exsDb = await exec<any[]>(t("exercises").select("*").limit(500));
    return { type: atype, ...previewAddVolume(weekPlanned, payload.muscle_groups || [], parseInt(payload.extra_sets) || 2, exsDb) };
  } else if (atype === "replace_exercise") {
    const query = (payload.exercise_query || "").trim();
    if (!query) throw new HttpError(400, "exercise_query is required for replace_exercise");
    const exsDb = await exec<any[]>(t("exercises").select("*").limit(500));
    return { type: atype, ...previewReplaceExercise(weekPlanned, query, exsDb) };
  }

  throw new HttpError(400, `Unknown intent type: ${atype}`);
});
