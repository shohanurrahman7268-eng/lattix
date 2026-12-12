export interface EvmChain {
  id: number;
  key: string;
  name: string;
  nativeSymbol: string;
  explorer: string;
  rpcUrls: string[];
  testnet?: boolean;
  faucet?: string;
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

/** Public testnets used by the Trade page's Testnet mode. Kept out of EVM_CHAINS so Kyber mainnet quotes stay unchanged. */
export const TESTNET_CHAINS: EvmChain[] = [
  {
    id: 11155111,
    key: "sepolia",
    name: "Ethereum Sepolia",
    nativeSymbol: "ETH",
    explorer: "https://sepolia.etherscan.io",
    rpcUrls: ["https://ethereum-sepolia-rpc.publicnode.com", "https://1rpc.io/sepolia"],
    testnet: true,
    faucet: "https://cloud.google.com/application/web3/faucet/ethereum/sepolia",
  },
  {
    id: 84532,
    key: "base-sepolia",
    name: "Base Sepolia",
    nativeSymbol: "ETH",
    explorer: "https://sepolia.basescan.org",
    rpcUrls: ["https://sepolia.base.org", "https://base-sepolia-rpc.publicnode.com"],
    testnet: true,
    faucet: "https://portal.cdp.coinbase.com/products/faucet",
  },
  {
    id: 421614,
    key: "arbitrum-sepolia",
    name: "Arbitrum Sepolia",
    nativeSymbol: "ETH",
    explorer: "https://sepolia.arbiscan.io",
    rpcUrls: ["https://sepolia-rollup.arbitrum.io/rpc", "https://arbitrum-sepolia-rpc.publicnode.com"],
    testnet: true,
    faucet: "https://www.alchemy.com/faucets/arbitrum-sepolia",
  },
];

export const USDC_FAUCET = "https://faucet.circle.com/";

export function chainByKey(key: string): EvmChain | undefined {
  return EVM_CHAINS.find((chain) => chain.key === key);
}

export function testnetByKey(key: string): EvmChain | undefined {
  return TESTNET_CHAINS.find((chain) => chain.key === key);
}

export function chainById(id: number): EvmChain | undefined {
  return EVM_CHAINS.find((chain) => chain.id === id) ?? TESTNET_CHAINS.find((chain) => chain.id === id);
}

export function explorerTx(chain: EvmChain, hash: string): string {
  return `${chain.explorer}/tx/${hash}`;
}
