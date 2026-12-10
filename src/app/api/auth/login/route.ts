import { login } from "@/lib/server/auth";
import { assertBrowserMutation, clientIp, json, readJson, route, sessionCookies } from "@/lib/server/http";
import { loginSchema, parseOr400 } from "@/lib/server/validators";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = route(async (req) => {
  assertBrowserMutation(req);
  const input = parseOr400(loginSchema, await readJson(req));
  const result = await login(input.email, input.password, clientIp(req));
  if (result.totpRequired) return json({ totpRequired: true, challengeToken: result.challengeToken });
  return json(
    { totpRequired: false, user: result.user, vault: result.vault },
    200,
    sessionCookies(result.token, result.csrf),
  );
});
