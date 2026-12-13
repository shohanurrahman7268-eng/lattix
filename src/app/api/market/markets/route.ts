import { getMarkets, parseMarketPage } from "@/lib/server/coingecko";
import { clientIp, HttpError, json, route } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = route(async (req) => {
  await rateLimit(`market:${clientIp(req)}`, 120, 60_000);
  const url = new URL(req.url);
  const page = parseMarketPage(url.searchParams.get("page"));
  if (page == null) throw new HttpError(400, "Page must be a number from 1 to 500.");
  const category = url.searchParams.get("category");
  if (category && category !== "solana-ecosystem") throw new HttpError(400, "Unknown market category.");
  const result = await getMarkets(page, undefined, category || undefined);
  return json(result, 200, new Headers(), result.available ? "public, max-age=60" : "no-store");
});
