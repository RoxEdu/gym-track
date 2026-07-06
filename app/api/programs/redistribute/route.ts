import { withUser, HttpError } from "@/lib/server/http";
import { t, exec } from "@/lib/server/supabaseAdmin";

export const dynamic = "force-dynamic";

export const POST = withUser(async ({ user }) => {
  const uid = user.id;
  const pid = user.active_program_id;
  if (!pid) throw new HttpError(404, "No active program");

  const todayStart = new Date();
  todayStart.setUTCHours(0, 0, 0, 0);
  const todayStartIso = todayStart.toISOString();

  const missed = await exec<any[]>(
    t("workouts").select("*").eq("program_id", pid).eq("user_id", uid)
      .eq("status", "scheduled").lt("scheduled_date", todayStartIso)
      .order("scheduled_date").limit(100)
  );
  if (!missed || !missed.length) return { redistributed: 0 };

  const latest = await exec<any[]>(
    t("workouts").select("*").eq("program_id", pid).eq("user_id", uid)
      .eq("status", "scheduled").order("scheduled_date", { ascending: false }).limit(1)
  );
  let base = new Date();
  if (latest && latest.length) {
    const latestDate = new Date(latest[0].scheduled_date);
    if (latestDate.getTime() >= base.getTime()) base = new Date(latestDate.getTime() + 86400000);
  }

  for (let i = 0; i < missed.length; i++) {
    const nd = new Date(base.getTime() + i * 86400000);
    nd.setUTCHours(6, 0, 0, 0);
    await exec(t("workouts").update({ scheduled_date: nd.toISOString(), rescheduled: true }).eq("id", missed[i].id));
  }
  return { redistributed: missed.length };
});
