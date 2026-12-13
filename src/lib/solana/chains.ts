import { PublicKey } from "@solana/web3.js";

export type SolanaCluster = "mainnet" | "devnet";

export interface SolanaNetwork {
  key: SolanaCluster;
  name: string;
  rpcUrls: string[];
  faucet?: string;
}

export const SOLANA_FAUCET = "https://faucet.solana.com";

export const SOLANA_CLUSTERS: Record<SolanaCluster, SolanaNetwork> = {
  mainnet: {
    key: "mainnet",
    name: "Solana",
    rpcUrls: ["https://api.mainnet-beta.solana.com", "https://solana-rpc.publicnode.com"],
  },
  devnet: {
    key: "devnet",
    name: "Solana Devnet",
    rpcUrls: ["https://api.devnet.solana.com", "https://solana-devnet-rpc.publicnode.com"],
    faucet: SOLANA_FAUCET,
  },
};

const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const SIGNATURE = /^[1-9A-HJ-NP-Za-km-z]{64,100}$/;

export function isSolanaAddress(value: string): boolean {
  const trimmed = value.trim();
  if (!ADDRESS.test(trimmed)) return false;
  try {
    return new PublicKey(trimmed).toBase58() === trimmed;
  } catch {
    return false;
  }
}

export function isSolanaSignature(value: string): boolean {
  return SIGNATURE.test(value.trim());
}

export function solanaCluster(key: string): SolanaNetwork | undefined {
  if (key !== "mainnet" && key !== "devnet") return undefined;
  return SOLANA_CLUSTERS[key];
}

export function solanaExplorerUrls(cluster: SolanaCluster, signature: string): { solscan: string; explorer: string } | null {
  const sig = signature.trim();
  if (!isSolanaSignature(sig)) return null;
  const query = cluster === "devnet" ? "?cluster=devnet" : "";
  return {
    solscan: `https://solscan.io/tx/${sig}${query}`,
    explorer: `https://explorer.solana.com/tx/${sig}${query}`,
  };
}

export function solanaExplorerLinks(notes: string): { solscan: string | null; explorer: string | null } {
  const solscan = notes.match(/https:\/\/solscan\.io\/tx\/[1-9A-HJ-NP-Za-km-z]{64,100}(?:\?cluster=devnet)?/)?.[0] ?? null;
  const explorer = notes.match(/https:\/\/explorer\.solana\.com\/tx\/[1-9A-HJ-NP-Za-km-z]{64,100}(?:\?cluster=devnet)?/)?.[0] ?? null;
  return { solscan, explorer };
}
