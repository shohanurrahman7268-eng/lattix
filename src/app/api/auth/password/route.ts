import { changePassword, requireSession } from "@/lib/server/auth";
import { assertCsrf, clientIp, json, readJson, route } from "@/lib/server/http";
import { parseOr400, passwordSchema } from "@/lib/server/validators";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = route(async (req) => {
  const session = await requireSession(req);
  assertCsrf(req, session.csrfSecret);
  const input = parseOr400(passwordSchema, await readJson(req));
  await changePassword(session.user.id, input, clientIp(req));
  return json({ ok: true });
});
