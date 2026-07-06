import { withUser } from "@/lib/server/http";
import { t, exec, execCount } from "@/lib/server/supabaseAdmin";

export const dynamic = "force-dynamic";

export const GET = withUser(async ({ user }) => {
  const uid = user.id;
  const pid = user.active_program_id;
  if (!pid) return { weeks: [] };

  const programResult = await exec<any[]>(t("programs").select("*").eq("id", pid).limit(1));
  const workouts = await exec<any[]>(
    t("workouts").select("*").eq("program_id", pid).eq("user_id", uid).order("scheduled_date").limit(200)
  );

  const byWeek: Record<number, any[]> = {};
  for (const w of workouts) {
    const wi = w.week_index || 0;
    (byWeek[wi] = byWeek[wi] || []).push(w);
  }

  const weeks: any[] = [];
  const today = new Date();
  for (const wi of Object.keys(byWeek).map(Number).sort((a, b) => a - b)) {
    const ws = byWeek[wi];
    const targetSets = ws.reduce((a, w) => a + (w.exercises || []).reduce((b: number, e: any) => b + (e.target_sets || 0), 0), 0);
    let completedSets = 0;
    for (const w of ws) {
      if (w.status === "completed") {
        const { count } = await execCount(
          t("workout_sets").select("id", { count: "exact", head: true }).eq("workout_id", w.id).eq("completed", true).neq("set_type", "warmup")
        );
        completedSets += count;
      }
    }
    const isCurrent = ws.length ? new Date(ws[0].scheduled_date) <= today : false;
    weeks.push({
      week_index: wi,
      is_deload: ws.length ? ws[0].is_deload || false : false,
      is_current: isCurrent,
      target_sets: targetSets,
      completed_sets: completedSets,
      workouts: ws.map((w) => ({ id: w.id, name: w.name, scheduled_date: w.scheduled_date, status: w.status })),
    });
  }
  return { program: programResult && programResult.length ? programResult[0] : null, weeks };
});
