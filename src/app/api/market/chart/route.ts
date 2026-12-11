import { getMarketChart, parseChartDays, parseCoinIds } from "@/lib/server/coingecko";
import { clientIp, HttpError, json, route } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = route(async (req) => {
  await rateLimit(`market:${clientIp(req)}`, 120, 60_000);
  const url = new URL(req.url);
  const ids = parseCoinIds(url.searchParams.get("id"));
  const id = ids?.length === 1 ? ids[0] : null;
  const days = parseChartDays(url.searchParams.get("days"));
  if (!id || days == null) throw new HttpError(400, "Send a coin id and a timeframe of 1, 7, 30, 90, or 365 days.");
  const result = await getMarketChart(id, days);
  const cache = result.available ? (days <= 7 ? "public, max-age=60" : "public, max-age=300") : "no-store";
  return json(result, 200, new Headers(), cache);
});
