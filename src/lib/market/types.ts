export interface MarketCoin {
  id: string;
  symbol: string;
  name: string;
  image: string;
  price: number;
  change24h: number | null;
  change7d: number | null;
  marketCap: number | null;
  volume: number | null;
  sparkline: number[];
}

export interface CoinRef {
  id: string;
  symbol: string;
  name: string;
}

export interface TickerCoin {
  id: string;
  symbol: string;
  name: string;
  image: string;
  price: number;
  change24h: number | null;
}

export interface GlobalStats {
  active: number;
  marketCap: number;
  volume: number;
  change24h: number | null;
  btcDominance: number | null;
  ethDominance: number | null;
}

export interface TrendingCoin {
  id: string;
  symbol: string;
  name: string;
  rank: number | null;
  change24h: number | null;
}

export interface SolanaAsset {
  id: string;
  symbol: string;
  name: string;
  image: string;
  price: number | null;
  change24h: number | null;
  marketCap: number | null;
  volume: number | null;
  decimals: number | null;
}

export interface MarketPayload<T> {
  available: boolean;
  stale?: boolean;
  reason?: "missing_key" | "upstream";
  data: T | null;
}

export const MARKET_PAGE_SIZE = 250;
