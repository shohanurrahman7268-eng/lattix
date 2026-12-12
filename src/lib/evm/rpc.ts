import type { EvmChain } from "@/lib/evm/chains";
import type { Eip1193Provider } from "@/lib/evm/wallet";

const READ_METHODS = new Set(["eth_call", "eth_getBalance", "eth_estimateGas", "eth_gasPrice", "eth_chainId"]);

/** A node answered and the call reverted. That is different from the RPC being unreachable. */
export function isCallRevert(error: unknown): boolean {
  const message = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return /revert|execution|vm exception|invalid opcode|panic|require\(/.test(message);
}

export async function jsonRpc(url: string, method: string, params: unknown[]): Promise<unknown> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error(`RPC failed (${response.status})`);
  const body = (await response.json()) as { result?: unknown; error?: { message?: string } };
  if (body.error) throw new Error(body.error.message || "RPC error");
  if (body.result == null) throw new Error("RPC returned no result.");
  return body.result;
}

/**
 * Read-only JSON-RPC. Uses the connected wallet when it is already on this chain.
 * Otherwise a testnet read goes through /api/testnet/rpc, because the page CSP
 * only allows connections to this origin. Never used to send a transaction.
 */
export async function callChain(
  chain: EvmChain,
  provider: Eip1193Provider | null,
  walletChainId: number | null,
  method: string,
  params: unknown[],
): Promise<unknown> {
  if (!READ_METHODS.has(method)) throw new Error("That RPC method is not a read.");
  if (provider && walletChainId === chain.id) {
    try {
      return await provider.request({ method, params });
    } catch (error) {
      if (isCallRevert(error)) throw error;
    }
  }
  if (chain.testnet) return proxyTestnetRead(chain.key, method, params);
  let last: unknown;
  for (const url of chain.rpcUrls) {
    try {
      return await jsonRpc(url, method, params);
    } catch (error) {
      last = error;
    }
  }
  throw last instanceof Error ? last : new Error("Testnet RPC unavailable.");
}

async function proxyTestnetRead(chainKey: string, method: string, params: unknown[]): Promise<unknown> {
  const response = await fetch("/api/testnet/rpc", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chain: chainKey, method, params }),
  });
  const body = (await response.json().catch(() => null)) as { result?: unknown; error?: string } | null;
  if (!body || body.error || body.result == null) throw new Error(body?.error || "Testnet RPC unavailable.");
  return body.result;
}
