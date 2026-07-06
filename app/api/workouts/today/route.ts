import { withUser } from "@/lib/server/http";
import { t, exec } from "@/lib/server/supabaseAdmin";

export const dynamic = "force-dynamic";

export const GET = withUser(async ({ user }) => {
  const pid = user.active_program_id;
  if (!pid) return { workout: null };

  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  const end = new Date();
  end.setUTCHours(23, 59, 59, 999);
  const todayStart = start.toISOString();
  const todayEnd = end.toISOString();

  let result = await exec<any[]>(
    t("workouts").select("*").eq("program_id", pid)
      .in("status", ["scheduled", "in_progress"])
      .gte("scheduled_date", todayStart).lte("scheduled_date", todayEnd)
      .limit(1)
  );
  if (result && result.length) return { workout: result[0] };

  result = await exec<any[]>(
    t("workouts").select("*").eq("program_id", pid)
      .eq("status", "scheduled").gte("scheduled_date", todayStart)
      .order("scheduled_date").limit(1)
  );
  return { workout: result && result.length ? result[0] : null };
});
