import { deleteAccount, destroySession, requireSession } from "@/lib/server/auth";
import { assertCsrf, clearSessionCookies, json, readJson, route } from "@/lib/server/http";
import { accountDeleteSchema, parseOr400 } from "@/lib/server/validators";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const DELETE = route(async (req) => {
  const session = await requireSession(req);
  assertCsrf(req, session.csrfSecret);
  const input = parseOr400(accountDeleteSchema, await readJson(req));
  await deleteAccount(session.user.id, input.password);
  await destroySession(req);
  return json({ ok: true }, 200, clearSessionCookies());
});
