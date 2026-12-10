import { disableTotp, requireSession } from "@/lib/server/auth";
import { assertCsrf, json, readJson, route } from "@/lib/server/http";
import { parseOr400 } from "@/lib/server/validators";
import { z } from "zod";

const schema = z.object({
  password: z.string().min(1).max(200),
  code: z.string().trim().regex(/^\d{6}$/),
});

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = route(async (req) => {
  const session = await requireSession(req);
  assertCsrf(req, session.csrfSecret);
  const input = parseOr400(schema, await readJson(req));
  await disableTotp(session.user.id, input.password, input.code);
  return json({ ok: true });
});
