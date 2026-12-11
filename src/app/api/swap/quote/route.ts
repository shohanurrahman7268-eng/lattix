import { z } from "zod";
import { quoteKyber } from "@/lib/server/kyber";
import { clientIp, HttpError, json, readJson, route } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";

const schema = z.object({
  chain: z.string().trim().min(1).max(32),
  tokenIn: z.string().trim(),
  tokenOut: z.string().trim(),
  amountIn: z.string().trim().regex(/^\d+$/),
  slippageBps: z.number().int().min(1).max(5000),
});

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = route(async (req) => {
  await rateLimit(`swap:${clientIp(req)}`, 40, 60_000);
  const parsed = schema.safeParse(await readJson(req));
  if (!parsed.success) throw new HttpError(400, "Check the chain, tokens, amount, and slippage.");
  try {
    const quote = await quoteKyber(parsed.data);
    return json({ available: true, quote });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Quote unavailable.";
    return json({ available: false, error: message });
  }
});
