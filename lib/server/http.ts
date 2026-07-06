import { NextResponse } from "next/server";
import { sb, t } from "./supabaseAdmin";

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function json(data: any, status = 200) {
  return NextResponse.json(data, { status });
}

// Verify the Supabase bearer token and load the caller's profile row.
export async function getCurrentUser(req: Request): Promise<any> {
  const authorization = req.headers.get("authorization");
  if (!authorization || !authorization.startsWith("Bearer ")) {
    throw new HttpError(401, "Not authenticated");
  }
  const token = authorization.split(" ", 2)[1] || authorization.slice(7);
  let userId: string;
  try {
    const resp = await sb().auth.getUser(token);
    if (resp.error || !resp.data?.user) throw new Error(resp.error?.message || "no user");
    userId = resp.data.user.id;
  } catch (e) {
    throw new HttpError(401, "Invalid token");
  }
  const result = await t("profiles").select("*").eq("id", userId).limit(1);
  if (result.error) throw new HttpError(500, result.error.message);
  if (!result.data || !result.data.length) {
    // Auto-provision a minimal profile so first-time Google sign-ins work.
    const authUser = (await sb().auth.getUser(token)).data.user;
    const newProfile: any = {
      id: userId,
      email: authUser?.email || null,
      name: (authUser?.user_metadata as any)?.full_name || (authUser?.user_metadata as any)?.name || authUser?.email || "Athlete",
      onboarded: false,
    };
    const ins = await t("profiles").insert(newProfile).select("*").limit(1);
    if (ins.error || !ins.data?.length) {
      throw new HttpError(401, "User profile not found");
    }
    const u = ins.data[0];
    u.user_id = u.id;
    return u;
  }
  const user = result.data[0];
  user.user_id = user.id;
  return user;
}

// Wrap a route handler: injects the authenticated user, maps HttpError → JSON.
export function withUser(
  fn: (ctx: { req: Request; user: any; params: any }) => Promise<any>
) {
  return async (req: Request, context: any) => {
    try {
      const params = context?.params ? await context.params : {};
      const user = await getCurrentUser(req);
      const result = await fn({ req, user, params });
      if (result instanceof NextResponse) return result;
      return json(result);
    } catch (e: any) {
      if (e instanceof HttpError) return json({ detail: e.message }, e.status);
      console.error("[api] error", e);
      return json({ detail: String(e?.message || e) }, 500);
    }
  };
}
