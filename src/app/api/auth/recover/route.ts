import { finishRecovery, startRecovery } from "@/lib/server/auth";
import { assertBrowserMutation, clientIp, json, readJson, route, sessionCookies } from "@/lib/server/http";
import { parseOr400, recoverFinishSchema, recoverStartSchema } from "@/lib/server/validators";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = route(async (req) => {
  assertBrowserMutation(req);
  const body = await readJson(req);
  if (body && typeof body === "object" && "recoveryToken" in body) {
    const input = parseOr400(recoverFinishSchema, body);
    const result = await finishRecovery(input);
    return json({ user: result.user, vault: result.vault }, 200, sessionCookies(result.token, result.csrf));
  }
  const input = parseOr400(recoverStartSchema, body);
  const result = await startRecovery(input, clientIp(req));
  return json(result);
});
