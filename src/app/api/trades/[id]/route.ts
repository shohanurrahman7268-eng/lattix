import { requireSession } from "@/lib/server/auth";
import { assertCsrf, HttpError, json, readJson, route } from "@/lib/server/http";
import { deleteTrade, updateTrade } from "@/lib/server/trades";
import { parseOr400, tradeWriteSchema } from "@/lib/server/validators";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const PUT = route(async (req, context) => {
  const session = await requireSession(req);
  assertCsrf(req, session.csrfSecret);
  const params = await context.params;
  const id = params?.id;
  if (!id) throw new HttpError(400, "Missing trade id.");
  const input = parseOr400(tradeWriteSchema, await readJson(req));
  if (input.id !== id) throw new HttpError(400, "Trade id does not match.");
  const trade = await updateTrade(session.user.id, id, input.ciphertext);
  return json({ trade });
});

export const DELETE = route(async (req, context) => {
  const session = await requireSession(req);
  assertCsrf(req, session.csrfSecret);
  const params = await context.params;
  const id = params?.id;
  if (!id) throw new HttpError(400, "Missing trade id.");
  await deleteTrade(session.user.id, id);
  return json({ ok: true });
});
