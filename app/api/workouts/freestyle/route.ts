import { withUser } from "@/lib/server/http";
import { t, exec } from "@/lib/server/supabaseAdmin";

export const dynamic = "force-dynamic";

// Lists standalone (non-program) workouts — quick-log + custom sessions — that
// are still open, so the Today page can surface them alongside the program.
export const GET = withUser(async ({ user }) => {
  const uid = user.id;
  const workouts = await exec<any[]>(
    t("workouts").select("id,name,scheduled_date,exercises,status").eq("user_id", uid)
      .is("program_id", null).in("status", ["scheduled", "in_progress"])
      .order("created_at", { ascending: false }).limit(20)
  );
  return { workouts };
});
