import { isSolanaAddress } from "@/lib/solana/chains";
import { parseMintDecimals } from "@/lib/solana/rpc";
import { getSolanaContract } from "@/lib/server/coingecko";
import { callSolanaRpc } from "@/lib/server/solana-rpc";
import { clientIp, HttpError, json, route } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = route(async (req) => {
  await rateLimit(`solana-token:${clientIp(req)}`, 60, 60_000);
  const mint = new URL(req.url).searchParams.get("mint")?.trim() ?? "";
  if (!isSolanaAddress(mint)) throw new HttpError(400, "That is not a Solana mint address.");
  try {
    const account = await callSolanaRpc("mainnet", "getAccountInfo", [mint, { encoding: "jsonParsed", commitment: "confirmed" }]);
    const decimals = parseMintDecimals(account);
    const listed = await getSolanaContract(mint);
    const coin = listed.available ? listed.data?.coin ?? null : null;
    const coingecko = !listed.available ? (listed.reason ?? "upstream") : coin ? "ok" : "unknown";
    return json({ decimals, coin, coingecko });
  } catch (error) {
    const message = error instanceof Error ? error.message : "That mint could not be read.";
    return json({ error: message });
  }
});
