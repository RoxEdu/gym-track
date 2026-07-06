import { withUser } from "@/lib/server/http";
import { t, exec } from "@/lib/server/supabaseAdmin";

export const dynamic = "force-dynamic";

export const GET = withUser(async ({ user, params }) => {
  const uid = user.id;
  const sets = await exec<any[]>(
    t("workout_sets").select("*").eq("user_id", uid).eq("exercise_id", params.id)
      .eq("completed", true).order("performed_at").limit(500)
  );
  return { sets };
});
