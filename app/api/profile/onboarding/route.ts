import { withUser, invalidateUserCache } from "@/lib/server/http";
import { t, exec } from "@/lib/server/supabaseAdmin";
import { DEFAULT_LANDMARKS } from "@/lib/server/seeds";

export const dynamic = "force-dynamic";

export const PUT = withUser(async ({ req, user }) => {
  const payload = await req.json();
  const uid = user.id;
  const update = { ...payload, onboarded: true };
  const result = await exec<any[]>(t("profiles").update(update).eq("id", uid).select("*"));
  invalidateUserCache(uid);
  const updated = result && result.length ? result[0] : { ...user, ...update };
  updated.user_id = updated.id;

  const existing = await exec<any[]>(t("volume_landmarks").select("id").eq("user_id", uid).limit(1));
  if (!existing || !existing.length) {
    await exec(t("volume_landmarks").insert({ user_id: uid, landmarks: DEFAULT_LANDMARKS }));
  }
  return updated;
});
