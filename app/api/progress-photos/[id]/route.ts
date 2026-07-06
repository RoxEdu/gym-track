import { withUser, HttpError } from "@/lib/server/http";
import { t, exec, sb } from "@/lib/server/supabaseAdmin";

export const dynamic = "force-dynamic";

export const DELETE = withUser(async ({ user, params }) => {
  const uid = user.id;
  const photoId = params.id;
  const result = await exec<any[]>(t("progress_photos").select("*").eq("id", photoId).eq("user_id", uid).limit(1));
  if (!result || !result.length) throw new HttpError(404, "Photo not found");
  const filename = result[0].filename;
  try {
    await sb().storage.from("progress-photos").remove([filename]);
  } catch {}
  await exec(t("progress_photos").delete().eq("id", photoId).eq("user_id", uid));
  return { ok: true };
});
