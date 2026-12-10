import { MAX_TRADES } from "@/lib/crypto/params";
import { getDb } from "@/lib/server/db";
import { HttpError } from "@/lib/server/http";
import { assertEnvelope } from "@/lib/server/validators";

export interface StoredTrade {
  id: string;
  ciphertext: string;
  createdAt: string;
  updatedAt: string;
}

interface TradeRow {
  id: string;
  ciphertext: string;
  created_at: string | Date;
  updated_at: string | Date;
}

function present(row: TradeRow): StoredTrade {
  return {
    id: row.id,
    ciphertext: row.ciphertext,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

export async function listTrades(userId: string): Promise<StoredTrade[]> {
  const db = await getDb();
  const rows = await db.query<TradeRow>(
    "SELECT id, ciphertext, created_at, updated_at FROM trades WHERE user_id = $1 ORDER BY updated_at DESC LIMIT $2",
    [userId, MAX_TRADES],
  );
  return rows.map(present);
}

async function assertCapacity(userId: string, adding: number): Promise<void> {
  const db = await getDb();
  const rows = await db.query<{ count: number }>("SELECT COUNT(*)::int AS count FROM trades WHERE user_id = $1", [userId]);
  if (Number(rows[0]?.count ?? 0) + adding > MAX_TRADES) {
    throw new HttpError(400, `A journal can hold ${MAX_TRADES} trades.`);
  }
}

export async function createTrade(userId: string, id: string, ciphertext: string): Promise<StoredTrade> {
  assertEnvelope(ciphertext);
  await assertCapacity(userId, 1);
  const db = await getDb();
  const rows = await db.query<TradeRow>(
    `INSERT INTO trades (id, user_id, ciphertext) VALUES ($1, $2, $3)
     ON CONFLICT (id) DO NOTHING
     RETURNING id, ciphertext, created_at, updated_at`,
    [id, userId, ciphertext],
  );
  const row = rows[0];
  if (!row) throw new HttpError(409, "A trade with that id already exists.");
  return present(row);
}

export async function createTrades(userId: string, trades: { id: string; ciphertext: string }[]): Promise<number> {
  for (const trade of trades) assertEnvelope(trade.ciphertext);
  await assertCapacity(userId, trades.length);
  const db = await getDb();
  return db.transaction(async (query) => {
    let inserted = 0;
    for (const trade of trades) {
      const rows = await query<{ id: string }>(
        `INSERT INTO trades (id, user_id, ciphertext) VALUES ($1, $2, $3)
         ON CONFLICT (id) DO NOTHING
         RETURNING id`,
        [trade.id, userId, trade.ciphertext],
      );
      if (rows[0]) inserted += 1;
    }
    return inserted;
  });
}

export async function updateTrade(userId: string, id: string, ciphertext: string): Promise<StoredTrade> {
  assertEnvelope(ciphertext);
  const db = await getDb();
  const rows = await db.query<TradeRow>(
    `UPDATE trades SET ciphertext = $1, updated_at = NOW()
     WHERE id = $2 AND user_id = $3
     RETURNING id, ciphertext, created_at, updated_at`,
    [ciphertext, id, userId],
  );
  const row = rows[0];
  if (!row) throw new HttpError(404, "Trade not found.");
  return present(row);
}

export async function deleteTrade(userId: string, id: string): Promise<void> {
  const db = await getDb();
  const rows = await db.query<{ id: string }>("DELETE FROM trades WHERE id = $1 AND user_id = $2 RETURNING id", [id, userId]);
  if (!rows[0]) throw new HttpError(404, "Trade not found.");
}
