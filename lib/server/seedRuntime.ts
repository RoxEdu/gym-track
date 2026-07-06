// Lazy seeding — replaces the FastAPI @app.on_event("startup") hook.
// Serverless has no startup, so we ensure seed data exists on first relevant call.
import { t, exec } from "./supabaseAdmin";
import { EXERCISES, SYSTEM_SPLITS } from "./seeds";

const uuid = () => crypto.randomUUID();
let seeded = false;

export async function ensureSeeded(): Promise<void> {
  if (seeded) return;
  try {
    const ex = await exec<any[]>(t("exercises").select("id").limit(1));
    if (!ex || !ex.length) {
      const docs = EXERCISES.map((e) => ({
        id: uuid(),
        name: e.name,
        category: e.category,
        equipment: e.equipment,
        movement: e.movement,
        primary_muscles: e.primary || [],
        subgroups: e.subgroups || {},
        youtube_id: e.youtube_id,
      }));
      await exec(t("exercises").insert(docs));
    }
  } catch (e) {
    console.warn("[seed] exercises skipped", e);
  }

  try {
    const sp = await exec<any[]>(t("splits").select("name").limit(200));
    const existing = new Set((sp || []).map((s) => s.name));
    const missing = SYSTEM_SPLITS.filter((s) => !existing.has(s.name));
    if (missing.length) {
      const sdocs = missing.map((s) => ({
        id: uuid(),
        name: s.name,
        days_per_week: s.days_per_week ?? (s.days || []).length,
        days: s.days || [],
      }));
      await exec(t("splits").insert(sdocs));
    }
  } catch (e) {
    console.warn("[seed] splits skipped", e);
  }

  seeded = true;
}
