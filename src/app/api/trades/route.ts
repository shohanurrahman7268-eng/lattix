import { requireSession } from "@/lib/server/auth";
import { assertCsrf, json, readJson, route } from "@/lib/server/http";
import { createTrade, listTrades } from "@/lib/server/trades";
import { parseOr400, tradeWriteSchema } from "@/lib/server/validators";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = route(async (req) => {
  const session = await requireSession(req);
  return json({ trades: await listTrades(session.user.id) });
});

export const POST = route(async (req) => {
  const session = await requireSession(req);
  assertCsrf(req, session.csrfSecret);
  const input = parseOr400(tradeWriteSchema, await readJson(req));
  const trade = await createTrade(session.user.id, input.id, input.ciphertext);
  return json({ trade }, 201);
});
