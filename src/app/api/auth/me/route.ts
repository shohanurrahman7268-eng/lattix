import { readSession } from "@/lib/server/auth";
import { json, route } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = route(async (req) => {
  const session = await readSession(req);
  if (!session) return json({ user: null }, 401);
  return json({ user: session.user, vault: session.vault });
});
