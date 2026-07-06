import { withUser } from "@/lib/server/http";
import { t, exec, execCount } from "@/lib/server/supabaseAdmin";
import { computeWeeklyVolume } from "@/lib/server/services";

export const dynamic = "force-dynamic";

export const GET = withUser(async ({ user }) => {
  const uid = user.id;
  const sets = await exec<any[]>(t("workout_sets").select("*").eq("user_id", uid).eq("completed", true).limit(5000));
  const exercises = await exec<any[]>(t("exercises").select("*").limit(500));
  const exsById: Record<string, any> = {};
  for (const e of exercises) exsById[e.id] = e;

  const today = new Date();
  const weekday = (today.getUTCDay() + 6) % 7;
  const weeksData: any[] = [];
  for (let i = 0; i < 8; i++) {
    const weekStart = new Date(today.getTime() - (weekday + 7 * i) * 86400000);
    weekStart.setUTCHours(0, 0, 0, 0);
    const vol = computeWeeklyVolume(sets, exsById, weekStart);
    weeksData.push({ week_start: weekStart.toISOString(), total_sets: Object.values(vol).reduce((a, b) => a + b, 0), by_subgroup: vol });
  }
  weeksData.reverse();

  const prs = await exec<any[]>(t("personal_records").select("*").eq("user_id", uid).order("created_at", { ascending: false }).limit(20));
  const body = await exec<any[]>(t("body_measurements").select("*").eq("user_id", uid).order("recorded_at").limit(200));
  const { count: completedCount } = await execCount(
    t("workouts").select("id", { count: "exact", head: true }).eq("user_id", uid).eq("status", "completed")
  );

  return {
    weekly_volume: weeksData,
    recent_prs: prs,
    body_history: body,
    completed_workouts: completedCount || 0,
    total_sets: sets.length,
  };
});
