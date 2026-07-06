import { withUser, HttpError } from "@/lib/server/http";
import { t, exec } from "@/lib/server/supabaseAdmin";
import { ensureSeeded } from "@/lib/server/seedRuntime";
import { generateProgramWorkouts } from "@/lib/server/services";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const POST = withUser(async ({ req, user }) => {
  await ensureSeeded();
  const payload = await req.json();
  const uid = user.id;
  const weeks = payload.weeks ?? 4;

  const splitResult = await exec<any[]>(t("splits").select("*").eq("id", payload.split_id).limit(1));
  if (!splitResult || !splitResult.length) throw new HttpError(404, "Split not found");
  const split = splitResult[0];
  const exercises = await exec<any[]>(t("exercises").select("*").limit(500));

  const programId = crypto.randomUUID();
  const now = new Date();
  const weekday = (now.getUTCDay() + 6) % 7; // Monday=0
  const start = new Date(now.getTime() + (((7 - weekday) % 7) * 86400000));
  start.setUTCHours(6, 0, 0, 0);

  const program = {
    id: programId,
    user_id: uid,
    split_id: split.id,
    split_name: split.name,
    weeks,
    current_week: 0,
    status: "active",
    start_date: start.toISOString(),
    created_at: now.toISOString(),
  };
  await exec(t("programs").insert(program));

  const workouts = generateProgramWorkouts(uid, programId, split, exercises, start, weeks);
  if (workouts.length) await exec(t("workouts").insert(workouts));

  await exec(t("profiles").update({ active_program_id: programId }).eq("id", uid));
  return { program, workouts_count: workouts.length };
});
