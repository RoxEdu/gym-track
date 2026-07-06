import { withUser, HttpError } from "@/lib/server/http";
import { t, exec } from "@/lib/server/supabaseAdmin";
import { generateAiSplitStructure } from "@/lib/server/services";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const POST = withUser(async ({ req }) => {
  const payload = await req.json();
  const result = await generateAiSplitStructure(
    payload.days_per_week,
    payload.description,
    payload.goal || "hypertrophy",
    payload.experience || "intermediate"
  );
  if (result.error) throw new HttpError(500, result.error);

  const split = {
    id: crypto.randomUUID(),
    name: result.name,
    description: result.description,
    frequency_per_week: result.frequency_per_week,
    days: result.days,
  };
  await exec(t("splits").insert(split));
  return split;
});
