import { withUser } from "@/lib/server/http";
import { t, exec } from "@/lib/server/supabaseAdmin";

export const dynamic = "force-dynamic";

export const GET = withUser(async ({ user }) => {
  const pid = user.active_program_id;
  if (!pid) return { program: null, workouts: [] };
  const programResult = await exec<any[]>(t("programs").select("*").eq("id", pid).limit(1));
  const workouts = await exec<any[]>(
    t("workouts").select("*").eq("program_id", pid).order("scheduled_date").limit(200)
  );
  return { program: programResult && programResult.length ? programResult[0] : null, workouts };
});
