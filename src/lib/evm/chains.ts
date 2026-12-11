export interface EvmChain {
  id: number;
  key: string;
  name: string;
  nativeSymbol: string;
  explorer: string;
  rpcUrls: string[];
}

export const NATIVE_TOKEN = "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee";

export const EVM_CHAINS: EvmChain[] = [
  {
    id: 1,
    key: "ethereum",
    name: "Ethereum",
    nativeSymbol: "ETH",
    explorer: "https://etherscan.io",
    rpcUrls: ["https://cloudflare-eth.com"],
  },
  {
    id: 8453,
    key: "base",
    name: "Base",
    nativeSymbol: "ETH",
    explorer: "https://basescan.org",
    rpcUrls: ["https://mainnet.base.org"],
  },
  {
    id: 42161,
    key: "arbitrum",
    name: "Arbitrum",
    nativeSymbol: "ETH",
    explorer: "https://arbiscan.io",
    rpcUrls: ["https://arb1.arbitrum.io/rpc"],
  },
  {
    id: 10,
    key: "optimism",
    name: "Optimism",
    nativeSymbol: "ETH",
    explorer: "https://optimistic.etherscan.io",
    rpcUrls: ["https://mainnet.optimism.io"],
  },
  {
    id: 137,
    key: "polygon",
    name: "Polygon",
    nativeSymbol: "POL",
    explorer: "https://polygonscan.com",
    rpcUrls: ["https://polygon-rpc.com"],
  },
  {
    id: 56,
    key: "bsc",
    name: "BNB Chain",
    nativeSymbol: "BNB",
    explorer: "https://bscscan.com",
    rpcUrls: ["https://bsc-dataseed.binance.org"],
  },
];

export function chainByKey(key: string): EvmChain | undefined {
  return EVM_CHAINS.find((chain) => chain.key === key);
}

export function chainById(id: number): EvmChain | undefined {
  return EVM_CHAINS.find((chain) => chain.id === id);
}

export function explorerTx(chain: EvmChain, hash: string): string {
  return `${chain.explorer}/tx/${hash}`;
}
