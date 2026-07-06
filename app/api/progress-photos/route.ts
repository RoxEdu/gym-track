import { withUser, HttpError } from "@/lib/server/http";
import { t, exec, sb } from "@/lib/server/supabaseAdmin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const GET = withUser(async ({ user }) => {
  const uid = user.id;
  return await exec<any[]>(
    t("progress_photos").select("*").eq("user_id", uid).order("created_at", { ascending: false }).limit(200)
  );
});

export const POST = withUser(async ({ req, user }) => {
  const uid = user.id;
  const form = await req.formData();
  const file = form.get("file") as File | null;
  if (!file) throw new HttpError(400, "No file provided");

  let ext = (file.name || "photo.jpg").split(".").pop()!.toLowerCase();
  if (!["jpg", "jpeg", "png", "heic", "webp"].includes(ext)) ext = "jpg";
  const filename = `${uid}/${crypto.randomUUID()}.${ext}`;
  const buffer = Buffer.from(await file.arrayBuffer());

  const store = sb().storage.from("progress-photos");
  const up = await store.upload(filename, buffer, { contentType: file.type || "image/jpeg", upsert: false });
  if (up.error) throw new HttpError(500, `Upload failed: ${up.error.message}`);
  const publicUrl = store.getPublicUrl(filename).data.publicUrl;

  const now = new Date().toISOString();
  const photoId = crypto.randomUUID();
  await exec(
    t("progress_photos").insert({ id: photoId, user_id: uid, url: publicUrl, filename, created_at: now })
  );
  return { id: photoId, url: publicUrl, created_at: now };
});
