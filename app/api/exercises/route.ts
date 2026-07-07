import { withUser, HttpError } from "@/lib/server/http";
import { t, exec } from "@/lib/server/supabaseAdmin";
import { ensureSeeded } from "@/lib/server/seedRuntime";
import { inferExerciseMetadata } from "@/lib/server/services";
import { findYouTubeId, parseYouTubeId } from "@/lib/server/youtube";

export const dynamic = "force-dynamic";

export const GET = withUser(async ({ req }) => {
  await ensureSeeded();
  const url = new URL(req.url);
  const category = url.searchParams.get("category");
  const equipment = url.searchParams.get("equipment");
  const search = url.searchParams.get("search");

  let q = t("exercises").select("*");
  if (category) q = q.eq("category", category);
  if (equipment) q = q.eq("equipment", equipment);
  if (search) q = q.ilike("name", `%${search}%`);
  const data = await exec<any[]>(q.limit(500));
  return data;
});

// Create a custom exercise permanently. Metadata (category/equipment/movement/
// subgroups) is inferred so it contributes to analytics; the video is resolved
// from a pasted link or by searching YouTube. Duplicate names return the
// existing row instead of inserting again.
export const POST = withUser(async ({ req }) => {
  const payload = await req.json();
  const name = String(payload.name || "").trim();
  if (name.length < 2) throw new HttpError(400, "Enter an exercise name");

  const existing = await exec<any[]>(t("exercises").select("*").ilike("name", name).limit(1));
  if (existing && existing.length) return { exercise: existing[0], existed: true };

  const meta = await inferExerciseMetadata(name);

  let youtubeId = parseYouTubeId(String(payload.youtube_url || ""));
  if (!youtubeId) {
    youtubeId = await findYouTubeId(`how to ${name} exercise proper form`);
  }

  const doc: any = {
    id: crypto.randomUUID(),
    name,
    category: meta.category,
    equipment: meta.equipment,
    movement: meta.movement,
    primary_muscles: meta.primary_muscles,
    subgroups: meta.subgroups,
    youtube_id: youtubeId,
  };
  await exec(t("exercises").insert(doc));
  return { exercise: doc, existed: false };
});
