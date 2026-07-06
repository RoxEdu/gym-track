import { withUser } from "@/lib/server/http";
import { t, exec } from "@/lib/server/supabaseAdmin";

export const dynamic = "force-dynamic";

export const POST = withUser(async ({ user, params }) => {
  const uid = user.id;
  const now = new Date().toISOString();
  await exec(
    t("workouts").update({ status: "in_progress", started_at: now }).eq("id", params.id).eq("user_id", uid)
  );
  return { ok: true };
});
