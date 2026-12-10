import { signup } from "@/lib/server/auth";
import { clientIp, json, readJson, route, sessionCookies, assertBrowserMutation } from "@/lib/server/http";
import { parseOr400, signupSchema } from "@/lib/server/validators";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = route(async (req) => {
  assertBrowserMutation(req);
  const input = parseOr400(signupSchema, await readJson(req));
  const result = await signup(input, clientIp(req));
  return json(
    { user: result.user, vault: result.vault },
    201,
    sessionCookies(result.token, result.csrf),
  );
});
