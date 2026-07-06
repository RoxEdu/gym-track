import { withUser } from "@/lib/server/http";
import { t, exec } from "@/lib/server/supabaseAdmin";
import { DEFAULT_LANDMARKS } from "@/lib/server/seeds";
import {
  computeWeeklyVolume, generateLlmWeeklyDigest, computeStreakDays,
  findWeakSubgroups, computeTopMovers,
} from "@/lib/server/services";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const POST = withUser(async ({ user }) => {
  const uid = user.id;
  const sets = await exec<any[]>(t("workout_sets").select("*").eq("user_id", uid).eq("completed", true).limit(5000));
  const exercises = await exec<any[]>(t("exercises").select("*").limit(500));
  const exsById: Record<string, any> = {};
  for (const e of exercises) exsById[e.id] = e;

  const today = new Date();
  const weekday = (today.getUTCDay() + 6) % 7;
  const weekStart = new Date(today.getTime() - weekday * 86400000);
  weekStart.setUTCHours(0, 0, 0, 0);
  const prevWeekStart = new Date(weekStart.getTime() - 7 * 86400000);
  const vol = computeWeeklyVolume(sets, exsById, weekStart);
  const prevVol = computeWeeklyVolume(sets, exsById, prevWeekStart);

  const lm = await exec<any[]>(t("volume_landmarks").select("*").eq("user_id", uid).limit(1));
  const landmarks = lm && lm.length ? (lm[0].landmarks || DEFAULT_LANDMARKS) : DEFAULT_LANDMARKS;

  const weekAgoIso = new Date(today.getTime() - 7 * 86400000).toISOString();
  const weekWorkouts = await exec<any[]>(t("workouts").select("*").eq("user_id", uid).gte("scheduled_date", weekAgoIso).limit(50));
  const completed = weekWorkouts.filter((w) => w.status === "completed").length;
  const compliance = completed / Math.max(1, weekWorkouts.length);

  const weekPrs = await exec<any[]>(t("personal_records").select("*").eq("user_id", uid).gte("created_at", weekAgoIso).limit(20));
  const allWorkouts = await exec<any[]>(t("workouts").select("*").eq("user_id", uid).limit(200));
  const streak = computeStreakDays(allWorkouts);
  const weak = findWeakSubgroups(vol, landmarks);
  const movers = computeTopMovers(vol, prevVol);

  const result = await generateLlmWeeklyDigest(user.name || "Athlete", vol, prevVol, weekPrs, compliance, completed, streak, weak, movers);
  const now = new Date().toISOString();
  const digest = {
    id: crypto.randomUUID(),
    user_id: uid,
    text: result.text,
    source: result.source || "fallback",
    data_snapshot: {
      weekly_volume: vol, previous_weekly_volume: prevVol,
      completed_workouts: completed, compliance,
      streak_days: streak, prs: weekPrs.slice(0, 5),
      weak_subgroups: weak.slice(0, 3), top_movers: movers.slice(0, 3),
    },
    week_start: weekStart.toISOString(),
    completed_workouts: completed,
    compliance,
    created_at: now,
  };
  await exec(t("weekly_digests").insert(digest));
  return digest;
});
