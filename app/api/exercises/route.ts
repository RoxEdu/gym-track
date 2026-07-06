import { withUser } from "@/lib/server/http";
import { t, exec } from "@/lib/server/supabaseAdmin";
import { ensureSeeded } from "@/lib/server/seedRuntime";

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
