import { z } from "zod";
import { callSolanaRpc } from "@/lib/server/solana-rpc";
import { clientIp, HttpError, json, readJson, route } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";

const schema = z.object({
  cluster: z.enum(["mainnet", "devnet"]),
  method: z.enum([
    "getBalance",
    "getAccountInfo",
    "getTokenAccountsByOwner",
    "getLatestBlockhash",
    "getMinimumBalanceForRentExemption",
    "sendTransaction",
    "getSignatureStatuses",
  ]),
  params: z.array(z.unknown()).max(8),
});

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = route(async (req) => {
  await rateLimit(`solana-rpc:${clientIp(req)}`, 180, 60_000);
  const parsed = schema.safeParse(await readJson(req));
  if (!parsed.success) throw new HttpError(400, "Check the Solana request.");
  try {
    const result = await callSolanaRpc(parsed.data.cluster, parsed.data.method, parsed.data.params);
    return json({ result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Solana RPC unavailable.";
    return json({ error: message });
  }
});
