import { getCoin, parseCoinIds } from "@/lib/server/coingecko";
import { clientIp, HttpError, json, route } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = route(async (req) => {
  await rateLimit(`market:${clientIp(req)}`, 120, 60_000);
  const ids = parseCoinIds(new URL(req.url).searchParams.get("id"));
  const id = ids?.length === 1 ? ids[0] : null;
  if (!id) throw new HttpError(400, "Send one CoinGecko coin id.");
  const result = await getCoin(id);
  return json(result, 200, new Headers(), result.available ? "public, max-age=60" : "no-store");
});
