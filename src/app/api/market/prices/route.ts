import { getPrices, parseCoinIds } from "@/lib/server/coingecko";
import { clientIp, HttpError, json, route } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = route(async (req) => {
  await rateLimit(`market:${clientIp(req)}`, 120, 60_000);
  const ids = parseCoinIds(new URL(req.url).searchParams.get("ids"));
  if (ids == null) throw new HttpError(400, "Send up to 40 CoinGecko coin ids.");
  const result = await getPrices(ids);
  return json(result, 200, new Headers(), result.available ? "public, max-age=60" : "no-store");
});
