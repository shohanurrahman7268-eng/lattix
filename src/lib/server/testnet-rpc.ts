import { testnetByKey } from "@/lib/evm/chains";
import { isCallRevert, jsonRpc } from "@/lib/evm/rpc";

const METHODS = new Set(["eth_call", "eth_getBalance", "eth_estimateGas", "eth_gasPrice"]);

/**
 * Read-only call to a public testnet RPC. The browser is not allowed to reach those hosts
 * (connect-src is 'self'), so the Trade page asks this server to read and then still has
 * the wallet sign the transaction.
 */
export async function readTestnetRpc(chainKey: string, method: string, params: unknown[]): Promise<unknown> {
  const chain = testnetByKey(chainKey);
  if (!chain) throw new Error("Unsupported testnet.");
  if (!METHODS.has(method)) throw new Error("That RPC method is not allowed.");
  if (JSON.stringify(params).length > 12_000) throw new Error("RPC request is too large.");
  let last: unknown;
  for (const url of chain.rpcUrls) {
    try {
      return await jsonRpc(url, method, params);
    } catch (error) {
      if (isCallRevert(error)) throw error;
      last = error;
    }
  }
  throw last instanceof Error ? last : new Error("Testnet RPC unavailable.");
}
