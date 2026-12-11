const SSL_QUERY_KEYS = ["sslmode", "sslrootcert", "sslcert", "sslkey", "uselibpqcompat"] as const;

export interface PostgresPoolOptions {
  connectionString: string;
  max: number;
  ssl?: { ca: string; rejectUnauthorized: true };
}

/** When `sslCa` is set, verify the server with that PEM and drop libpq SSL query params that would override it. */
export function buildPostgresPoolOptions(connectionString: string, sslCa: string | undefined): PostgresPoolOptions {
  const raw = sslCa?.trim();
  if (!raw) return { connectionString, max: 1 };
  const ca = raw.replace(/\\n/g, "\n");
  return {
    connectionString: stripSslQuery(connectionString),
    max: 1,
    ssl: { ca, rejectUnauthorized: true },
  };
}

function stripSslQuery(connectionString: string): string {
  try {
    const url = new URL(connectionString);
    for (const key of SSL_QUERY_KEYS) url.searchParams.delete(key);
    return url.toString();
  } catch {
    return connectionString
      .replace(/([?&])(sslmode|sslrootcert|sslcert|sslkey|uselibpqcompat)=[^&]*/g, "$1")
      .replace(/\?&/g, "?")
      .replace(/&&/g, "&")
      .replace(/[?&]$/, "");
  }
}
