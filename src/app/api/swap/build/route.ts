import { z } from "zod";
import { buildKyber } from "@/lib/server/kyber";
import { clientIp, HttpError, json, readJson, route } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";

const schema = z.object({
  chain: z.string().trim().min(1).max(32),
  routeSummary: z.record(z.string(), z.unknown()),
  sender: z.string().trim(),
  recipient: z.string().trim(),
  slippageBps: z.number().int().min(1).max(5000),
});

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = route(async (req) => {
  await rateLimit(`swap:${clientIp(req)}`, 20, 60_000);
  const parsed = schema.safeParse(await readJson(req));
  if (!parsed.success) throw new HttpError(400, "The swap could not be prepared.");
  try {
    const swap = await buildKyber(parsed.data);
    return json({ available: true, swap });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Swap unavailable.";
    return json({ available: false, error: message });
  }
});
