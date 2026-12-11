import { mkdirSync } from "node:fs";
import { buildPostgresPoolOptions } from "@/lib/server/postgres-config";
import { SCHEMA_STATEMENTS } from "@/lib/server/schema";

export type Query = <T = Record<string, unknown>>(text: string, params?: unknown[]) => Promise<T[]>;

interface Database {
  query: Query;
  transaction<T>(fn: (query: Query) => Promise<T>): Promise<T>;
}

const globalDb = globalThis as unknown as { __lattixDb?: Promise<Database> };
let opening: Promise<Database> | null = null;

export function getDb(): Promise<Database> {
  // Vitest isolates modules per file and uses a fresh in-memory database.
  // Next bundles each route separately, so dev and production share one handle on globalThis.
  if (process.env.NODE_ENV === "test") {
    if (!opening) opening = openDatabase();
    return opening;
  }
  if (!globalDb.__lattixDb) {
    globalDb.__lattixDb = openDatabase().catch((error: unknown) => {
      delete globalDb.__lattixDb;
      throw error;
    });
  }
  return globalDb.__lattixDb;
}

async function openDatabase(): Promise<Database> {
  if (process.env.VERCEL && !process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required on Vercel. PGlite is only for local development.");
  }
  if (!process.env.SERVER_ENCRYPTION_KEY) {
    throw new Error("SERVER_ENCRYPTION_KEY is not set. Run npm run setup or copy .env.example.");
  }
  const driver =
    process.env.DATABASE_DRIVER ?? (process.env.DATABASE_URL ? "postgres" : "pglite");
  const db = driver === "postgres" ? await openPostgres() : await openPglite();
  for (const statement of SCHEMA_STATEMENTS) {
    await db.query(statement);
  }
  return db;
}

async function openPostgres(): Promise<Database> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set.");
  const { default: pg } = await import("pg");
  const pool = new pg.Pool(buildPostgresPoolOptions(connectionString, process.env.DATABASE_SSL_CA));
  const query: Query = async (text, params = []) => {
    const result = await pool.query(text, params);
    return result.rows;
  };
  return {
    query,
    async transaction(fn) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const result = await fn(async (text, params = []) => (await client.query(text, params)).rows);
        await client.query("COMMIT");
        return result;
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    },
  };
}

async function openPglite(): Promise<Database> {
  const { PGlite } = await import("@electric-sql/pglite");
  const dir = process.env.PGLITE_DATA_DIR ?? ".data/pglite";
  if (dir !== "memory") mkdirSync(dir, { recursive: true });
  const client = dir === "memory" ? new PGlite() : new PGlite(dir);
  const raw: Query = async <T = Record<string, unknown>>(text: string, params: unknown[] = []) => {
    const result = await client.query(text, params);
    return result.rows as T[];
  };
  let tail: Promise<unknown> = Promise.resolve();
  const enqueue = <T>(fn: () => Promise<T>): Promise<T> => {
    const run = tail.then(fn, fn);
    tail = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  };
  return {
    query: (text, params) => enqueue(() => raw(text, params)),
    transaction(fn) {
      return enqueue(async () => {
        await raw("BEGIN");
        try {
          const result = await fn(raw);
          await raw("COMMIT");
          return result;
        } catch (error) {
          await raw("ROLLBACK");
          throw error;
        }
      });
    },
  };
}

/** Test helper. The next getDb() opens a fresh database. */
export function resetDbForTests(): void {
  opening = null;
  delete globalDb.__lattixDb;
}
