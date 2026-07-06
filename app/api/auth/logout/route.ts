import { json } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export async function POST() {
  return json({ ok: true });
}
