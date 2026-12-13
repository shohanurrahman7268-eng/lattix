import { WSOL_MINT } from "@/lib/solana/wrap";

export interface SolanaToken {
  id: string;
  mint: string;
  symbol: string;
  name: string;
  decimals: number;
  native?: boolean;
  coinId: string | null;
}

const SOL: SolanaToken = {
  id: "sol",
  mint: WSOL_MINT,
  symbol: "SOL",
  name: "Solana",
  decimals: 9,
  native: true,
  coinId: "solana",
};

const WSOL: SolanaToken = {
  id: "wsol",
  mint: WSOL_MINT,
  symbol: "WSOL",
  name: "Wrapped SOL",
  decimals: 9,
  native: false,
  coinId: "solana",
};

export const SOLANA_MAINNET_TOKENS: SolanaToken[] = [
  SOL,
  {
    id: "usdc",
    mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    symbol: "USDC",
    name: "USD Coin",
    decimals: 6,
    coinId: "usd-coin",
  },
  {
    id: "jup",
    mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
    symbol: "JUP",
    name: "Jupiter",
    decimals: 6,
    coinId: "jupiter-exchange-solana",
  },
  {
    id: "bonk",
    mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
    symbol: "BONK",
    name: "Bonk",
    decimals: 5,
    coinId: "bonk",
  },
  {
    id: "wif",
    mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm",
    symbol: "WIF",
    name: "dogwifhat",
    decimals: 6,
    coinId: "dogwifcoin",
  },
];

export const SOLANA_DEVNET_TOKENS: SolanaToken[] = [SOL, WSOL];

export const SOLANA_SPOTLIGHT_IDS = ["solana", "usd-coin", "jupiter-exchange-solana", "bonk", "dogwifcoin"] as const;

export function tokensForCluster(cluster: "mainnet" | "devnet"): SolanaToken[] {
  return cluster === "devnet" ? SOLANA_DEVNET_TOKENS : SOLANA_MAINNET_TOKENS;
}

export function findSolanaToken(cluster: "mainnet" | "devnet", idOrSymbol: string): SolanaToken | undefined {
  const needle = idOrSymbol.trim().toLowerCase();
  return tokensForCluster(cluster).find((token) => token.id === needle || token.symbol.toLowerCase() === needle);
}
