import { requireSession } from "@/lib/server/auth";
import { assertCsrf, json, readJson, route } from "@/lib/server/http";
import { createTrades } from "@/lib/server/trades";
import { parseOr400, tradeBatchSchema } from "@/lib/server/validators";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = route(async (req) => {
  const session = await requireSession(req);
  assertCsrf(req, session.csrfSecret);
  const input = parseOr400(tradeBatchSchema, await readJson(req));
  const inserted = await createTrades(session.user.id, input.trades);
  return json({ inserted }, 201);
});
