import { withUser } from "@/lib/server/http";
import { t, exec } from "@/lib/server/supabaseAdmin";

export const dynamic = "force-dynamic";

export const GET = withUser(async ({ user }) => {
  const pid = user.active_program_id;
  if (!pid) return { workouts: [] };
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  const workouts = await exec<any[]>(
    t("workouts").select("id,name,scheduled_date,exercises,status").eq("program_id", pid)
      .in("status", ["scheduled", "in_progress"]).gte("scheduled_date", start.toISOString())
      .order("scheduled_date").limit(20)
  );
  return { workouts };
});
