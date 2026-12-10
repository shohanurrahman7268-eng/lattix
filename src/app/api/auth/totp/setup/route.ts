import { beginTotpSetup, requireSession, storePendingTotp } from "@/lib/server/auth";
import { assertCsrf, json, route } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = route(async (req) => {
  const session = await requireSession(req);
  assertCsrf(req, session.csrfSecret);
  const created = beginTotpSetup(session.user.email);
  await storePendingTotp(session.user.id, created.base32);
  return json({ uri: created.uri, secret: created.base32 });
});
