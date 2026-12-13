export function parseLamports(result: unknown): bigint {
  const value = (result as { value?: unknown } | null)?.value;
  if (typeof value === "number" && Number.isInteger(value) && value >= 0) return BigInt(value);
  if (typeof value === "bigint" && value >= 0n) return value;
  if (typeof value === "string" && /^\d+$/.test(value)) return BigInt(value);
  throw new Error("Balance unavailable.");
}

export function parseSplBalance(result: unknown): bigint {
  const rows = (result as { value?: unknown } | null)?.value;
  if (!Array.isArray(rows) || rows.length === 0) return 0n;
  let total = 0n;
  for (const row of rows) {
    const amount = (row as { account?: { data?: { parsed?: { info?: { tokenAmount?: { amount?: unknown } } } } } } | null)?.account?.data
      ?.parsed?.info?.tokenAmount?.amount;
    if (typeof amount !== "string" || !/^\d+$/.test(amount)) continue;
    total += BigInt(amount);
  }
  return total;
}

export function parseMintDecimals(result: unknown): number {
  const parsed = (result as { value?: { data?: { parsed?: { type?: unknown; info?: { decimals?: unknown } } } } | null } | null)?.value?.data
    ?.parsed;
  if (!parsed || parsed.type !== "mint") throw new Error("That address is not a Solana mint.");
  const decimals = parsed.info?.decimals;
  if (typeof decimals !== "number" || !Number.isInteger(decimals) || decimals < 0 || decimals > 18) {
    throw new Error("That mint does not publish decimals.");
  }
  return decimals;
}

export function parseAccountExists(result: unknown): boolean {
  const value = (result as { value?: unknown } | null)?.value;
  return value != null;
}

export function parseBlockhash(result: unknown): { blockhash: string; lastValidBlockHeight: number } {
  const value = (result as { value?: { blockhash?: unknown; lastValidBlockHeight?: unknown } } | null)?.value;
  if (!value || typeof value.blockhash !== "string" || value.blockhash.length < 32) throw new Error("Solana did not return a blockhash.");
  const height = typeof value.lastValidBlockHeight === "number" ? value.lastValidBlockHeight : Number(value.lastValidBlockHeight);
  if (!Number.isFinite(height)) throw new Error("Solana did not return a blockhash.");
  return { blockhash: value.blockhash, lastValidBlockHeight: height };
}

export function parseSignatureStatus(result: unknown): "confirmed" | "failed" | "pending" {
  const value = (result as { value?: unknown } | null)?.value;
  if (!Array.isArray(value) || value.length === 0 || value[0] == null) return "pending";
  const row = value[0] as { err?: unknown; confirmationStatus?: unknown };
  if (row.err) return "failed";
  if (row.confirmationStatus === "confirmed" || row.confirmationStatus === "finalized") return "confirmed";
  return "pending";
}
