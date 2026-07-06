import { withUser } from "@/lib/server/http";
import { t, exec } from "@/lib/server/supabaseAdmin";
import { callGroqChat } from "@/lib/server/groq";
import {
  buildChatSystemPrompt, parseCoachAction, detectPlanIntent,
  previewRescheduleWeek, previewRemoveExercises, previewAddVolume, previewReplaceExercise,
} from "@/lib/server/services";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const POST = withUser(async ({ req, user }) => {
  const uid = user.id;
  const pid = user.active_program_id;
  const body = await req.json();
  const payloadMessages: any[] = body.messages || [];

  let recentWorkouts: any[] = [];
  let prs: any[] = [];
  try {
    [recentWorkouts, prs] = await Promise.all([
      exec<any[]>(t("workouts").select("name,completed_at").eq("user_id", uid).eq("status", "completed").order("completed_at", { ascending: false }).limit(8)),
      exec<any[]>(t("personal_records").select("*").eq("user_id", uid).order("e1rm", { ascending: false }).limit(10)),
    ]);
  } catch (e) {
    console.warn("Chat context fetch failed", e);
  }

  let weekCompleted: any[] = [];
  let weekPlanned: any[] = [];
  let program: any = null;

  if (pid) {
    try {
      const now = new Date();
      const weekday = (now.getUTCDay() + 6) % 7;
      const weekStartStr = new Date(now.getTime() - weekday * 86400000).toISOString().slice(0, 10);
      const weekEndStr = new Date(now.getTime() + (7 - weekday) * 86400000).toISOString().slice(0, 10);
      const [pR, weekR] = await Promise.all([
        exec<any[]>(t("programs").select("split_name,current_week,weeks").eq("id", pid).limit(1)),
        exec<any[]>(t("workouts").select("id,name,status,scheduled_date,exercises").eq("user_id", uid).eq("program_id", pid).gte("scheduled_date", weekStartStr).lte("scheduled_date", weekEndStr).order("scheduled_date")),
      ]);
      program = pR && pR.length ? pR[0] : null;
      for (const w of weekR || []) {
        if (w.status === "completed") weekCompleted.push(w);
        else if (["scheduled", "in_progress"].includes(w.status)) weekPlanned.push(w);
      }
    } catch (e) {
      console.warn("Chat week context fetch failed", e);
      try {
        const pR = await exec<any[]>(t("programs").select("split_name,current_week,weeks").eq("id", pid).limit(1));
        program = pR && pR.length ? pR[0] : null;
      } catch {}
    }
  }

  const hasProgram = Boolean(pid && program);

  const systemPrompt = buildChatSystemPrompt(user, program, recentWorkouts, prs, weekCompleted, weekPlanned, hasProgram);
  const messages = [{ role: "system", content: systemPrompt }, ...payloadMessages.map((m: any) => ({ role: m.role, content: m.content }))];

  const rawReply = await callGroqChat(messages);
  let [cleanReply, actionIntent] = parseCoachAction(rawReply);

  if (!actionIntent) {
    const lastUser = [...payloadMessages].reverse().find((m: any) => m.role === "user");
    actionIntent = detectPlanIntent(lastUser?.content || "");
  }

  let actionPreview: any = null;
  if (actionIntent) {
    const atype = actionIntent.type;
    if (!hasProgram) {
      actionPreview = {
        type: "no_program",
        summary: "I can't modify a plan that doesn't exist yet. Set up a program first (Today tab → start your program), then ask me again and I'll have something to work with.",
        cta_label: "Go to Today",
        cta_path: "/today",
      };
    } else {
      try {
        if (atype === "reschedule_week") {
          actionPreview = { type: atype, ...previewRescheduleWeek(weekPlanned, parseInt(actionIntent.days) || 3) };
        } else if (atype === "remove_exercises") {
          const exsDb = await exec<any[]>(t("exercises").select("*").limit(500));
          actionPreview = { type: atype, ...previewRemoveExercises(weekPlanned, actionIntent.muscle_groups || [], exsDb) };
        } else if (atype === "add_volume") {
          const exsDb = await exec<any[]>(t("exercises").select("*").limit(500));
          actionPreview = { type: atype, ...previewAddVolume(weekPlanned, actionIntent.muscle_groups || [], parseInt(actionIntent.extra_sets) || 2, exsDb) };
        } else if (atype === "replace_exercise") {
          const query = actionIntent.exercise_query || actionIntent.exercise_name || "";
          const exsDb = await exec<any[]>(t("exercises").select("*").limit(500));
          actionPreview = { type: atype, ...previewReplaceExercise(weekPlanned, query, exsDb) };
        }
      } catch (e) {
        console.warn("Coach action preview failed", e);
      }
    }
  }

  return { message: cleanReply, action: actionPreview };
});
