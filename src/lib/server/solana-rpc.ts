import { isSolanaAddress, isSolanaSignature, solanaCluster, type SolanaCluster } from "@/lib/solana/chains";

const METHODS = new Set([
  "getBalance",
  "getAccountInfo",
  "getTokenAccountsByOwner",
  "getLatestBlockhash",
  "getMinimumBalanceForRentExemption",
  "sendTransaction",
  "getSignatureStatuses",
]);

export interface SolanaRpcDeps {
  fetch?: typeof fetch;
}

function assertParams(method: string, params: unknown[]): void {
  if (method === "getBalance" || method === "getAccountInfo") {
    if (!isSolanaAddress(String(params[0] ?? ""))) throw new Error("Account address is invalid.");
    return;
  }
  if (method === "getTokenAccountsByOwner") {
    const filter = params[1] as { mint?: unknown } | undefined;
    if (!isSolanaAddress(String(params[0] ?? "")) || !filter || !isSolanaAddress(String(filter.mint ?? ""))) {
      throw new Error("Token account request is invalid.");
    }
    return;
  }
  if (method === "getLatestBlockhash") return;
  if (method === "getMinimumBalanceForRentExemption") {
    const size = params[0];
    if (typeof size !== "number" || !Number.isInteger(size) || size < 0 || size > 10_000) throw new Error("Rent request is invalid.");
    return;
  }
  if (method === "sendTransaction") {
    const raw = params[0];
    if (typeof raw !== "string" || raw.length < 32 || raw.length > 8_000) throw new Error("Transaction is invalid.");
    return;
  }
  if (method === "getSignatureStatuses") {
    const ids = params[0];
    if (!Array.isArray(ids) || ids.length < 1 || ids.length > 5 || ids.some((id) => typeof id !== "string" || !isSolanaSignature(id))) {
      throw new Error("Signature is invalid.");
    }
  }
}

async function solanaJsonRpc(url: string, method: string, params: unknown[], fetchImpl: typeof fetch): Promise<unknown> {
  const response = await fetchImpl(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error(`Solana RPC failed (${response.status})`);
  const body = (await response.json()) as { result?: unknown; error?: { message?: string } };
  if (body.error) throw new Error(body.error.message || "Solana RPC error");
  if (body.result === undefined) throw new Error("Solana RPC returned no result.");
  return body.result;
}

export async function callSolanaRpc(cluster: SolanaCluster, method: string, params: unknown[], deps: SolanaRpcDeps = {}): Promise<unknown> {
  const network = solanaCluster(cluster);
  if (!network) throw new Error("Unsupported Solana cluster.");
  if (!METHODS.has(method)) throw new Error("That RPC method is not allowed.");
  if (JSON.stringify(params).length > 20_000) throw new Error("RPC request is too large.");
  assertParams(method, params);
  const fetchImpl = deps.fetch ?? fetch;
  let last: unknown;
  for (const url of network.rpcUrls) {
    try {
      return await solanaJsonRpc(url, method, params, fetchImpl);
    } catch (error) {
      last = error;
    }
  }
  throw last instanceof Error ? last : new Error("Solana RPC unavailable.");
}
