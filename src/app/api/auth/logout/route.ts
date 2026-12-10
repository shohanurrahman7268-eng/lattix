import { destroySession } from "@/lib/server/auth";
import { assertBrowserMutation, clearSessionCookies, json, route } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = route(async (req) => {
  assertBrowserMutation(req);
  await destroySession(req);
  return json({ ok: true }, 200, clearSessionCookies());
});
