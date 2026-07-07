import { withUser } from "@/lib/server/http";
import { t, exec } from "@/lib/server/supabaseAdmin";

export const dynamic = "force-dynamic";

// All measurement columns we accept. Circumferences are stored in cm and body
// weight in kg (canonical units, same as onboarding). `arm_cm` is kept for
// backwards compatibility with rows logged before the expanded set existed.
const FIELDS = [
  "weight_kg",
  "body_fat_pct",
  "neck_cm",
  "shoulders_cm",
  "chest_cm",
  "waist_cm",
  "belly_cm",
  "hips_cm",
  "bicep_cm",
  "forearm_cm",
  "wrist_cm",
  "thigh_cm",
  "calf_cm",
  "arm_cm",
  "notes",
];

// Insert tolerating columns that may not have been migrated yet: if Postgres
// rejects an unknown column, drop it and retry so logging never hard-fails on a
// partially-migrated database (mirrors execSetWrite for workout_sets).
async function insertTolerant(doc: any): Promise<any> {
  let row = { ...doc };
  for (let attempt = 0; attempt < FIELDS.length + 1; attempt++) {
    try {
      await exec(t("body_measurements").insert(row));
      return row;
    } catch (e: any) {
      const msg = String(e?.message || e);
      const bad = FIELDS.find((f) => f in row && msg.includes(f));
      if (!bad) throw e;
      const { [bad]: _drop, ...rest } = row;
      row = rest;
    }
  }
  return row;
}

export const POST = withUser(async ({ req, user }) => {
  const uid = user.id;
  const payload = await req.json();
  const doc: any = { id: crypto.randomUUID(), user_id: uid, recorded_at: new Date().toISOString() };
  for (const f of FIELDS) if (payload[f] !== null && payload[f] !== undefined && payload[f] !== "") doc[f] = payload[f];
  const saved = await insertTolerant(doc);
  if (payload.weight_kg) {
    await exec(t("profiles").update({ weight_kg: payload.weight_kg }).eq("id", uid));
  }
  return saved;
});

export const GET = withUser(async ({ user }) => {
  const uid = user.id;
  return await exec<any[]>(
    t("body_measurements").select("*").eq("user_id", uid).order("recorded_at", { ascending: false }).limit(500)
  );
});
