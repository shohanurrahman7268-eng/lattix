import { NATIVE_TOKEN, type EvmChain } from "@/lib/evm/chains";
import { TESTNET_DEX } from "@/lib/testnet/contracts";

export interface EvmToken {
  address: string;
  symbol: string;
  name: string;
  decimals: number;
  native?: boolean;
}

const USDC = (address: string): EvmToken => ({ address, symbol: "USDC", name: "USD Coin", decimals: 6 });
const USDT = (address: string): EvmToken => ({ address, symbol: "USDT", name: "Tether USD", decimals: 6 });
const WETH = (address: string): EvmToken => ({ address, symbol: "WETH", name: "Wrapped Ether", decimals: 18 });

export const POPULAR_TOKENS: Record<string, EvmToken[]> = {
  ethereum: [
    { address: NATIVE_TOKEN, symbol: "ETH", name: "Ether", decimals: 18, native: true },
    WETH("0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2"),
    USDC("0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48"),
    USDT("0xdAC17F958D2ee523a2206206994597C13D831ec7"),
    { address: "0x6B175474E89094C44Da98b954EedeAC495271d0F", symbol: "DAI", name: "Dai", decimals: 18 },
    { address: "0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599", symbol: "WBTC", name: "Wrapped Bitcoin", decimals: 8 },
  ],
  base: [
    { address: NATIVE_TOKEN, symbol: "ETH", name: "Ether", decimals: 18, native: true },
    WETH("0x4200000000000000000000000000000000000006"),
    USDC("0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913"),
    { address: "0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf", symbol: "cbBTC", name: "Coinbase BTC", decimals: 8 },
  ],
  arbitrum: [
    { address: NATIVE_TOKEN, symbol: "ETH", name: "Ether", decimals: 18, native: true },
    WETH("0x82aF49447D8a07e3bd95BD0d56f35241523fBab1"),
    USDC("0xaf88d065e77c8cC2239327C5EDb3A432268e5831"),
    USDT("0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9"),
    { address: "0x2f2a2543B76A4166549F7aaB2e75Bef0aefC5B0f", symbol: "WBTC", name: "Wrapped Bitcoin", decimals: 8 },
  ],
  optimism: [
    { address: NATIVE_TOKEN, symbol: "ETH", name: "Ether", decimals: 18, native: true },
    WETH("0x4200000000000000000000000000000000000006"),
    USDC("0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85"),
    USDT("0x94b008aA00579c1307B0EF2c499aD98a8ce58e58"),
  ],
  polygon: [
    { address: NATIVE_TOKEN, symbol: "POL", name: "Polygon", decimals: 18, native: true },
    { address: "0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270", symbol: "WPOL", name: "Wrapped POL", decimals: 18 },
    USDC("0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359"),
    USDT("0xc2132D05D31c914a87C6611C10748AEb04B58e8F"),
    WETH("0x7ceB23fD6bC0adD59E62ac25578270cFf1b9f619"),
  ],
  bsc: [
    { address: NATIVE_TOKEN, symbol: "BNB", name: "BNB", decimals: 18, native: true },
    { address: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", symbol: "WBNB", name: "Wrapped BNB", decimals: 18 },
    USDC("0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d"),
    USDT("0x55d398326f99059fF775485246999027B3197955"),
    { address: "0x7130d2A12B9BCbFAe4f2634d864A1Ee1Ce3Ead9c", symbol: "BTCB", name: "Bitcoin BEP2", decimals: 18 },
  ],
};

function testnetTokens(chainKey: string): EvmToken[] {
  const dex = TESTNET_DEX[chainKey];
  if (!dex) return [];
  return [
    { address: NATIVE_TOKEN, symbol: "ETH", name: "Ether", decimals: 18, native: true },
    WETH(dex.weth),
    USDC(dex.usdc),
  ];
}

export function tokensFor(chainKey: string): EvmToken[] {
  return POPULAR_TOKENS[chainKey] ?? testnetTokens(chainKey);
}

export function findToken(chain: EvmChain, addressOrSymbol: string): EvmToken | undefined {
  const needle = addressOrSymbol.trim().toLowerCase();
  return tokensFor(chain.key).find(
    (token) => token.address.toLowerCase() === needle || token.symbol.toLowerCase() === needle,
  );
}

export function isNativeToken(address: string): boolean {
  return address.toLowerCase() === NATIVE_TOKEN;
}
