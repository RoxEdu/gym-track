import { withUser, HttpError } from "@/lib/server/http";
import { t, exec } from "@/lib/server/supabaseAdmin";
import { generateProgramWorkouts } from "@/lib/server/services";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const POST = withUser(async ({ req, user }) => {
  const uid = user.id;
  let payload: any = {};
  try { payload = await req.json(); } catch {}
  const pid = user.active_program_id;
  if (!pid) throw new HttpError(404, "No active program");

  const currentResult = await exec<any[]>(t("programs").select("*").eq("id", pid).limit(1));
  if (!currentResult || !currentResult.length) throw new HttpError(404, "Program not found");
  const current = currentResult[0];
  const splitResult = await exec<any[]>(t("splits").select("*").eq("id", current.split_id).limit(1));
  const exercises = await exec<any[]>(t("exercises").select("*").limit(500));

  const weeks = parseInt(payload.weeks) || 4;
  const newId = crypto.randomUUID();
  const now = new Date();
  const weekday = (now.getUTCDay() + 6) % 7;
  let start = new Date(now.getTime() + (((7 - weekday) % 7) * 86400000));
  if (start.toISOString().slice(0, 10) <= now.toISOString().slice(0, 10)) {
    start = new Date(start.getTime() + 7 * 86400000);
  }
  start.setUTCHours(6, 0, 0, 0);

  const split = splitResult && splitResult.length ? splitResult[0] : current;
  const program = {
    id: newId,
    user_id: uid,
    split_id: split.id,
    split_name: split.name || current.split_name,
    weeks,
    current_week: 0,
    status: "active",
    start_date: start.toISOString(),
    created_at: now.toISOString(),
  };
  await exec(t("programs").insert(program));

  const workouts = generateProgramWorkouts(uid, newId, split, exercises, start, weeks);
  if (workouts.length) await exec(t("workouts").insert(workouts));
  await exec(t("programs").update({ status: "completed" }).eq("id", pid));
  await exec(t("profiles").update({ active_program_id: newId }).eq("id", uid));
  return { program, workouts_count: workouts.length };
});
