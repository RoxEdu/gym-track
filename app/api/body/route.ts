import { withUser } from "@/lib/server/http";
import { t, exec } from "@/lib/server/supabaseAdmin";

export const dynamic = "force-dynamic";

const FIELDS = ["weight_kg", "body_fat_pct", "chest_cm", "waist_cm", "arm_cm", "thigh_cm", "notes"];

export const POST = withUser(async ({ req, user }) => {
  const uid = user.id;
  const payload = await req.json();
  const doc: any = { id: crypto.randomUUID(), user_id: uid, recorded_at: new Date().toISOString() };
  for (const f of FIELDS) if (payload[f] !== null && payload[f] !== undefined) doc[f] = payload[f];
  await exec(t("body_measurements").insert(doc));
  if (payload.weight_kg) {
    await exec(t("profiles").update({ weight_kg: payload.weight_kg }).eq("id", uid));
  }
  return doc;
});

export const GET = withUser(async ({ user }) => {
  const uid = user.id;
  return await exec<any[]>(
    t("body_measurements").select("*").eq("user_id", uid).order("recorded_at", { ascending: false }).limit(500)
  );
});
