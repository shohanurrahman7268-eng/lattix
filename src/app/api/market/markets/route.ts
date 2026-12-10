import { getMarkets, parseMarketPage } from "@/lib/server/coingecko";
import { clientIp, HttpError, json, route } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = route(async (req) => {
  await rateLimit(`market:${clientIp(req)}`, 120, 60_000);
  const page = parseMarketPage(new URL(req.url).searchParams.get("page"));
  if (page == null) throw new HttpError(400, "Page must be a number from 1 to 500.");
  const result = await getMarkets(page);
  return json(result, 200, new Headers(), result.available ? "public, max-age=60" : "no-store");
});
