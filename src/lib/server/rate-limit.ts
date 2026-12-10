import { getDb } from "@/lib/server/db";
import { HttpError } from "@/lib/server/http";

export async function rateLimit(bucket: string, limit: number, windowMs: number): Promise<void> {
  const db = await getDb();
  const rows = await db.query<{ count: number; window_start: string | Date }>(
    "SELECT count, window_start FROM rate_limits WHERE bucket = $1",
    [bucket],
  );
  const now = Date.now();
  const existing = rows[0];
  const fresh = !existing || now - new Date(existing.window_start).getTime() >= windowMs;
  if (fresh) {
    await db.query(
      `INSERT INTO rate_limits (bucket, count, window_start) VALUES ($1, 1, NOW())
       ON CONFLICT (bucket) DO UPDATE SET count = 1, window_start = NOW()`,
      [bucket],
    );
    return;
  }
  if (Number(existing.count) >= limit) {
    throw new HttpError(429, "Too many attempts. Wait a few minutes and try again.");
  }
  await db.query("UPDATE rate_limits SET count = count + 1 WHERE bucket = $1", [bucket]);
}
