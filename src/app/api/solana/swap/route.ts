import { z } from "zod";
import { buildJupiterSwap } from "@/lib/server/jupiter";
import { clientIp, HttpError, json, readJson, route } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";

const schema = z.object({
  quoteResponse: z.record(z.string(), z.unknown()),
  userPublicKey: z.string().trim(),
});

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = route(async (req) => {
  await rateLimit(`solana-swap:${clientIp(req)}`, 20, 60_000);
  const parsed = schema.safeParse(await readJson(req));
  if (!parsed.success) throw new HttpError(400, "The swap could not be prepared.");
  try {
    const swap = await buildJupiterSwap(parsed.data);
    return json({ available: true, swap });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Swap unavailable.";
    return json({ available: false, error: message });
  }
});
