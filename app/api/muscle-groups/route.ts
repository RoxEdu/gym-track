import { withUser } from "@/lib/server/http";
import { MUSCLE_GROUPS } from "@/lib/server/seeds";

export const dynamic = "force-dynamic";

export const GET = withUser(async () => MUSCLE_GROUPS);
