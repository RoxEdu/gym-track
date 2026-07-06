import { withUser } from "@/lib/server/http";
import { t, exec } from "@/lib/server/supabaseAdmin";
import { ensureSeeded } from "@/lib/server/seedRuntime";

export const dynamic = "force-dynamic";

export const GET = withUser(async () => {
  await ensureSeeded();
  return await exec<any[]>(t("splits").select("*").limit(50));
});
