import { z } from "zod";
import { clientIp, HttpError, json, readJson, route } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { readTestnetRpc } from "@/lib/server/testnet-rpc";

const schema = z.object({
  chain: z.string().trim().min(1).max(32),
  method: z.enum(["eth_call", "eth_getBalance", "eth_estimateGas", "eth_gasPrice"]),
  params: z.array(z.unknown()).max(4),
});

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = route(async (req) => {
  await rateLimit(`testnet-rpc:${clientIp(req)}`, 180, 60_000);
  const parsed = schema.safeParse(await readJson(req));
  if (!parsed.success) throw new HttpError(400, "Check the testnet request.");
  try {
    const result = await readTestnetRpc(parsed.data.chain, parsed.data.method, parsed.data.params);
    return json({ result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Testnet RPC unavailable.";
    return json({ error: message });
  }
});
