"use client";

import type { SolanaCluster } from "@/lib/solana/chains";
import { isSolanaSignature } from "@/lib/solana/chains";
import { encodeBase64 } from "@/lib/solana/base64";
import { parseSignatureStatus } from "@/lib/solana/rpc";

export async function solanaRpc(cluster: SolanaCluster, method: string, params: unknown[]): Promise<unknown> {
  const response = await fetch("/api/solana/rpc", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ cluster, method, params }),
  });
  const body = (await response.json().catch(() => ({}))) as { result?: unknown; error?: string };
  if (!response.ok || body.error || body.result === undefined) {
    throw new Error(body.error || "Solana RPC unavailable.");
  }
  return body.result;
}

export async function sendSolanaTransaction(cluster: SolanaCluster, signed: Uint8Array): Promise<string> {
  const result = await solanaRpc(cluster, "sendTransaction", [
    encodeBase64(signed),
    { encoding: "base64", preflightCommitment: "confirmed", maxRetries: 3 },
  ]);
  if (typeof result !== "string" || !isSolanaSignature(result)) throw new Error("The network did not return a signature.");
  return result;
}

export async function waitForSolanaSignature(cluster: SolanaCluster, signature: string): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < 90_000) {
    const result = await solanaRpc(cluster, "getSignatureStatuses", [[signature], { searchTransactionHistory: true }]);
    const status = parseSignatureStatus(result);
    if (status === "confirmed") return;
    if (status === "failed") throw new Error("The transaction failed on Solana.");
    await new Promise((resolve) => setTimeout(resolve, 2_000));
  }
  throw new Error("Timed out waiting for the transaction.");
}
