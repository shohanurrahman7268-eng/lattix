import { randomToken } from "@/lib/bytes";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export function json(body: unknown, status = 200, headers = new Headers(), cache = "no-store"): Response {
  headers.set("content-type", "application/json; charset=utf-8");
  headers.set("cache-control", cache);
  return new Response(JSON.stringify(body), { status, headers });
}

type RouteContext = { params: Promise<Record<string, string>> };

export function route(handler: (req: Request, context: RouteContext) => Promise<Response>) {
  return async (req: Request, context: RouteContext) => {
    try {
      return await handler(req, context);
    } catch (error) {
      if (error instanceof HttpError) return json({ error: error.message }, error.status);
      const message = error instanceof Error ? error.message : "Something went wrong.";
      if (message.includes("SERVER_ENCRYPTION_KEY") || message.includes("DATABASE_URL")) {
        return json({ error: message }, 500);
      }
      console.error(message);
      return json({ error: "Something went wrong." }, 500);
    }
  };
}

export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new HttpError(400, "Invalid JSON.");
  }
}

export function clientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  const ip = (forwarded?.split(",")[0] ?? req.headers.get("x-real-ip") ?? "local").trim();
  return ip.slice(0, 64) || "local";
}

export function readCookie(req: Request, name: string): string | null {
  const raw = req.headers.get("cookie");
  if (!raw) return null;
  for (const part of raw.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

const SESSION_SECONDS = 60 * 60 * 24 * 14;

export function sessionCookies(token: string, csrf: string, maxAge = SESSION_SECONDS): Headers {
  const headers = new Headers();
  headers.append("set-cookie", cookie("lattix_session", token, { httpOnly: true, maxAge }));
  headers.append("set-cookie", cookie("lattix_csrf", csrf, { httpOnly: false, maxAge }));
  return headers;
}

export function clearSessionCookies(): Headers {
  const headers = new Headers();
  headers.append("set-cookie", cookie("lattix_session", "", { httpOnly: true, maxAge: 0 }));
  headers.append("set-cookie", cookie("lattix_csrf", "", { httpOnly: false, maxAge: 0 }));
  return headers;
}

function cookie(name: string, value: string, opts: { httpOnly: boolean; maxAge: number }): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  const httpOnly = opts.httpOnly ? "; HttpOnly" : "";
  return `${name}=${value}; Path=/; SameSite=Lax; Max-Age=${opts.maxAge}${httpOnly}${secure}`;
}

export function assertBrowserMutation(req: Request): void {
  if (req.headers.get("x-lattix-request") !== "1") {
    throw new HttpError(403, "Missing request header.");
  }
  if (req.method !== "DELETE") {
    const contentType = req.headers.get("content-type") ?? "";
    if (!contentType.includes("application/json")) throw new HttpError(415, "Send JSON.");
  }
}

export function assertCsrf(req: Request, csrfSecret: string): void {
  assertBrowserMutation(req);
  const header = req.headers.get("x-csrf-token");
  const cookieValue = readCookie(req, "lattix_csrf");
  if (!header || !cookieValue || header !== cookieValue || header !== csrfSecret) {
    throw new HttpError(403, "CSRF check failed.");
  }
}

export function newSessionMaterial(): { token: string; csrf: string } {
  return { token: randomToken(), csrf: randomToken() };
}
