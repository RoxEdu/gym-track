import { withUser, HttpError } from "@/lib/server/http";
import { t, exec } from "@/lib/server/supabaseAdmin";

export const dynamic = "force-dynamic";

export const GET = withUser(async ({ user, params }) => {
  const uid = user.id;
  const exerciseId = params.id;
  const exResult = await exec<any[]>(t("exercises").select("*").eq("id", exerciseId).limit(1));
  if (!exResult || !exResult.length) throw new HttpError(404, "Not found");
  const history = await exec<any[]>(
    t("workout_sets").select("*").eq("user_id", uid).eq("exercise_id", exerciseId)
      .eq("completed", true).order("performed_at", { ascending: false }).limit(50)
  );
  const pr = await exec<any[]>(
    t("personal_records").select("*").eq("user_id", uid).eq("exercise_id", exerciseId).limit(1)
  );
  return { exercise: exResult[0], history, pr: pr && pr.length ? pr[0] : null };
});
