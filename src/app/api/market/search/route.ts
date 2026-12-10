import { searchCoins } from "@/lib/server/coingecko";
import { clientIp, json, route } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = route(async (req) => {
  await rateLimit(`market:${clientIp(req)}`, 120, 60_000);
  const query = (new URL(req.url).searchParams.get("q") ?? "").replace(/[^\p{L}\p{N}\s._-]/gu, "").slice(0, 64);
  const result = await searchCoins(query);
  return json(result, 200, new Headers(), result.available ? "public, max-age=60" : "no-store");
});
