import { withUser } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export const GET = withUser(async ({ user }) => user);
