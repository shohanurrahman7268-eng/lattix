import { enableTotp, requireSession } from "@/lib/server/auth";
import { assertCsrf, json, readJson, route } from "@/lib/server/http";
import { codeSchema, parseOr400 } from "@/lib/server/validators";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = route(async (req) => {
  const session = await requireSession(req);
  assertCsrf(req, session.csrfSecret);
  const input = parseOr400(codeSchema, await readJson(req));
  await enableTotp(session.user.id, input.code);
  return json({ ok: true });
});
