import { withUser } from "@/lib/server/http";
import { t, exec } from "@/lib/server/supabaseAdmin";
import { DEFAULT_LANDMARKS } from "@/lib/server/seeds";
import {
  computeWeeklyVolume, generateDeterministicInsights, computeStreakDays,
  computeRecoveryScore, findWeakSubgroups, computeTopMovers,
} from "@/lib/server/services";

export const dynamic = "force-dynamic";

export const GET = withUser(async ({ user }) => {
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

  const workouts = await exec<any[]>(t("workouts").select("*").eq("user_id", uid).limit(200));
  const prs = await exec<any[]>(t("personal_records").select("*").eq("user_id", uid).order("created_at", { ascending: false }).limit(10));

  const streak = computeStreakDays(workouts);
  const insights = generateDeterministicInsights(uid, vol, landmarks, workouts, prs, streak);

  const weekAgo = new Date(today.getTime() - 4 * 86400000).toISOString();
  const stim = await exec<any[]>(t("stimulus_events").select("*").eq("user_id", uid).gte("created_at", weekAgo).limit(200));
  const recovery = computeRecoveryScore(stim);

  const weak = findWeakSubgroups(vol, landmarks);
  const movers = computeTopMovers(vol, prevVol);
  const digest = await exec<any[]>(t("weekly_digests").select("*").eq("user_id", uid).order("created_at", { ascending: false }).limit(1));

  return {
    insights, weekly_volume: vol, previous_weekly_volume: prevVol,
    landmarks, recovery,
    digest: digest && digest.length ? digest[0] : null,
    streak_days: streak, weak_subgroups: weak, top_movers: movers,
  };
});
