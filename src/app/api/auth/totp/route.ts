import { completeTotp } from "@/lib/server/auth";
import { assertBrowserMutation, clientIp, json, readJson, route, sessionCookies } from "@/lib/server/http";
import { parseOr400, totpSchema } from "@/lib/server/validators";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = route(async (req) => {
  assertBrowserMutation(req);
  const input = parseOr400(totpSchema, await readJson(req));
  const result = await completeTotp(input.challengeToken, input.code, clientIp(req));
  return json({ user: result.user, vault: result.vault }, 200, sessionCookies(result.token, result.csrf));
});
