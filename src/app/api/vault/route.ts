import { requireSession, rotateRecoveryKey } from "@/lib/server/auth";
import { assertCsrf, json, readJson, route } from "@/lib/server/http";
import { parseOr400, recoveryRotateSchema } from "@/lib/server/validators";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = route(async (req) => {
  const session = await requireSession(req);
  return json({ vault: session.vault, user: session.user });
});

export const PUT = route(async (req) => {
  const session = await requireSession(req);
  assertCsrf(req, session.csrfSecret);
  const input = parseOr400(recoveryRotateSchema, await readJson(req));
  await rotateRecoveryKey(session.user.id, input);
  return json({ ok: true });
});
