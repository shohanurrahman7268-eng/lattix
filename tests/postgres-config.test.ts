import { describe, expect, it } from "vitest";
import { buildPostgresPoolOptions } from "@/lib/server/postgres-config";

describe("DATABASE_SSL_CA", () => {
  it("keeps the connection string unchanged when no CA is set", () => {
    const url = "postgresql://user:secret@db.example:5432/lattix?sslmode=require";
    const options = buildPostgresPoolOptions(url, undefined);
    expect(options.connectionString).toBe(url);
    expect(options.ssl).toBeUndefined();
  });

  it("verifies with the PEM and strips libpq SSL params", () => {
    const options = buildPostgresPoolOptions(
      "postgresql://user:pw@db.supabase.co:5432/postgres?sslmode=require&sslrootcert=system&uselibpqcompat=true",
      "-----BEGIN CERTIFICATE-----\\nMIIROOT\\n-----END CERTIFICATE-----",
    );
    expect(options.connectionString).not.toContain("sslmode");
    expect(options.connectionString).not.toContain("sslrootcert");
    expect(options.connectionString).not.toContain("uselibpqcompat");
    expect(options.ssl?.rejectUnauthorized).toBe(true);
    expect(options.ssl?.ca).toBe("-----BEGIN CERTIFICATE-----\nMIIROOT\n-----END CERTIFICATE-----");
  });
});