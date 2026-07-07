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
  const today = new Date();
  const weekAgo = new Date(today.getTime() - 4 * 86400000).toISOString();

  // These reads are independent — fire them together instead of awaiting in series.
  const [sets, exercises, lm, workouts, prs, stim, digest] = await Promise.all([
    exec<any[]>(t("workout_sets").select("*").eq("user_id", uid).eq("completed", true).limit(5000)),
    exec<any[]>(t("exercises").select("*").limit(500)),
    exec<any[]>(t("volume_landmarks").select("*").eq("user_id", uid).limit(1)),
    exec<any[]>(t("workouts").select("*").eq("user_id", uid).limit(200)),
    exec<any[]>(t("personal_records").select("*").eq("user_id", uid).order("created_at", { ascending: false }).limit(10)),
    exec<any[]>(t("stimulus_events").select("*").eq("user_id", uid).gte("created_at", weekAgo).limit(200)),
    exec<any[]>(t("weekly_digests").select("*").eq("user_id", uid).order("created_at", { ascending: false }).limit(1)),
  ]);

  const exsById: Record<string, any> = {};
  for (const e of exercises) exsById[e.id] = e;

  const weekday = (today.getUTCDay() + 6) % 7;
  const weekStart = new Date(today.getTime() - weekday * 86400000);
  weekStart.setUTCHours(0, 0, 0, 0);
  const prevWeekStart = new Date(weekStart.getTime() - 7 * 86400000);
  const vol = computeWeeklyVolume(sets, exsById, weekStart);
  const prevVol = computeWeeklyVolume(sets, exsById, prevWeekStart);

  const landmarks = lm && lm.length ? (lm[0].landmarks || DEFAULT_LANDMARKS) : DEFAULT_LANDMARKS;

  const streak = computeStreakDays(workouts);
  const insights = generateDeterministicInsights(uid, vol, landmarks, workouts, prs, streak);
  const recovery = computeRecoveryScore(stim);

  const weak = findWeakSubgroups(vol, landmarks);
  const movers = computeTopMovers(vol, prevVol);

  return {
    insights, weekly_volume: vol, previous_weekly_volume: prevVol,
    landmarks, recovery,
    digest: digest && digest.length ? digest[0] : null,
    streak_days: streak, weak_subgroups: weak, top_movers: movers,
  };
});
