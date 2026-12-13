import {
  MARKET_PAGE_SIZE,
  type CoinRef,
  type GlobalStats,
  type MarketCoin,
  type MarketPayload,
  type SolanaAsset,
  type TickerCoin,
  type TrendingCoin,
} from "@/lib/market/types";

const TTL_QUOTE = 60_000;
const TTL_LIST = 24 * 60 * 60 * 1000;
const PRO_BASE = "https://pro-api.coingecko.com/api/v3";
const DEMO_BASE = "https://api.coingecko.com/api/v3";

export interface MarketDeps {
  fetch?: typeof fetch;
  now?: () => number;
  env?: Record<string, string | undefined>;
}

interface CacheEntry {
  freshUntil: number;
  value: unknown;
}

const cache = new Map<string, CacheEntry>();

export function resetMarketCache(): void {
  cache.clear();
}

interface Endpoint {
  base: string;
  header: string;
  key: string;
}

export function coingeckoEndpoint(env: Record<string, string | undefined> = process.env): Endpoint | null {
  const key = env.COINGECKO_API_KEY?.trim() ?? "";
  if (!key) return null;
  const plan = env.COINGECKO_API_PLAN?.trim().toLowerCase();
  if (plan === "demo") return { base: DEMO_BASE, header: "x-cg-demo-api-key", key };
  return { base: PRO_BASE, header: "x-cg-pro-api-key", key };
}

function depsOf(deps: MarketDeps = {}) {
  return {
    fetch: deps.fetch ?? fetch,
    now: deps.now ?? Date.now,
    env: deps.env ?? process.env,
  };
}

class UpstreamError extends Error {
  constructor(status: number) {
    super(`CoinGecko request failed (${status})`);
  }
}

async function cgFetch(path: string, deps: ReturnType<typeof depsOf>): Promise<unknown> {
  const endpoint = coingeckoEndpoint(deps.env);
  if (!endpoint) throw new Error("missing_key");
  const headers = new Headers({ accept: "application/json" });
  headers.set(endpoint.header, endpoint.key);
  let response: Response;
  try {
    response = await deps.fetch(`${endpoint.base}${path}`, { headers });
  } catch {
    throw new UpstreamError(0);
  }
  if (!response.ok) throw new UpstreamError(response.status);
  return response.json();
}

async function cached<T>(key: string, ttl: number, load: () => Promise<T>, now: number): Promise<{ value: T; stale: boolean } | null> {
  const hit = cache.get(key);
  if (hit && hit.freshUntil > now) return { value: hit.value as T, stale: false };
  try {
    const value = await load();
    cache.set(key, { value, freshUntil: now + ttl });
    return { value, stale: false };
  } catch {
    if (hit) return { value: hit.value as T, stale: true };
    return null;
  }
}

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function downsample(values: unknown, points = 32): number[] {
  if (!Array.isArray(values)) return [];
  const series = values.filter((value): value is number => typeof value === "number" && Number.isFinite(value));
  if (series.length <= points) return series;
  const out: number[] = [];
  for (let i = 0; i < points; i += 1) {
    const index = Math.round((i * (series.length - 1)) / (points - 1));
    out.push(series[index]!);
  }
  return out;
}

function asMarketCoin(row: unknown): MarketCoin | null {
  if (!row || typeof row !== "object") return null;
  const coin = row as Record<string, unknown>;
  const id = typeof coin.id === "string" ? coin.id : "";
  const price = num(coin.current_price);
  if (!id || price == null) return null;
  const spark = coin.sparkline_in_7d as { price?: unknown } | undefined;
  return {
    id,
    symbol: String(coin.symbol ?? ""),
    name: String(coin.name ?? id),
    image: typeof coin.image === "string" ? coin.image : "",
    price,
    change24h: num(coin.price_change_percentage_24h),
    change7d: num(coin.price_change_percentage_7d_in_currency),
    marketCap: num(coin.market_cap),
    volume: num(coin.total_volume),
    sparkline: downsample(spark?.price),
  };
}

const marketsQuery = "vs_currency=usd&order=market_cap_desc&sparkline=true&price_change_percentage=24h,7d";

export async function getMarkets(
  page: number,
  deps?: MarketDeps,
  category?: string,
): Promise<MarketPayload<{ page: number; perPage: number; coins: MarketCoin[] }>> {
  const resolved = depsOf(deps);
  if (!coingeckoEndpoint(resolved.env)) return { available: false, reason: "missing_key", data: null };
  const safePage = page;
  const categoryQuery = category ? `&category=${encodeURIComponent(category)}` : "";
  const loaded = await cached(
    category ? `markets:${safePage}:${category}` : `markets:${safePage}`,
    TTL_QUOTE,
    async () => {
      const body = await cgFetch(
        `/coins/markets?${marketsQuery}&per_page=${MARKET_PAGE_SIZE}&page=${safePage}${categoryQuery}`,
        resolved,
      );
      if (!Array.isArray(body)) throw new UpstreamError(502);
      return body.map(asMarketCoin).filter((coin): coin is MarketCoin => coin != null);
    },
    resolved.now(),
  );
  if (!loaded) return { available: false, reason: "upstream", data: null };
  return {
    available: true,
    stale: loaded.stale,
    data: { page: safePage, perPage: MARKET_PAGE_SIZE, coins: loaded.value },
  };
}

export async function getTicker(deps?: MarketDeps): Promise<MarketPayload<{ coins: TickerCoin[] }>> {
  const markets = await getMarkets(1, deps);
  if (!markets.available || !markets.data) return { available: false, reason: markets.reason, data: null };
  return {
    available: true,
    stale: markets.stale,
    data: {
      coins: markets.data.coins.slice(0, 12).map((coin) => ({
        id: coin.id,
        symbol: coin.symbol,
        name: coin.name,
        image: coin.image,
        price: coin.price,
        change24h: coin.change24h,
      })),
    },
  };
}

export async function getCoin(id: string, deps?: MarketDeps): Promise<MarketPayload<{ coin: MarketCoin | null }>> {
  const resolved = depsOf(deps);
  if (!coingeckoEndpoint(resolved.env)) return { available: false, reason: "missing_key", data: null };
  const loaded = await cached(
    `coin:${id}`,
    TTL_QUOTE,
    async () => {
      const body = await cgFetch(`/coins/markets?${marketsQuery}&ids=${encodeURIComponent(id)}`, resolved);
      if (!Array.isArray(body)) throw new UpstreamError(502);
      return asMarketCoin(body[0]);
    },
    resolved.now(),
  );
  if (!loaded) return { available: false, reason: "upstream", data: null };
  return { available: true, stale: loaded.stale, data: { coin: loaded.value } };
}

async function loadList(resolved: ReturnType<typeof depsOf>): Promise<CoinRef[]> {
  const body = await cgFetch("/coins/list", resolved);
  if (!Array.isArray(body)) throw new UpstreamError(502);
  const coins: CoinRef[] = [];
  for (const row of body) {
    if (!row || typeof row !== "object") continue;
    const coin = row as Record<string, unknown>;
    if (typeof coin.id !== "string" || typeof coin.symbol !== "string") continue;
    coins.push({ id: coin.id, symbol: coin.symbol, name: typeof coin.name === "string" ? coin.name : coin.id });
  }
  return coins;
}

export async function searchCoins(
  query: string,
  deps?: MarketDeps,
): Promise<MarketPayload<{ coins: CoinRef[]; total: number; matches: number }>> {
  const resolved = depsOf(deps);
  if (!coingeckoEndpoint(resolved.env)) return { available: false, reason: "missing_key", data: null };
  const loaded = await cached("list", TTL_LIST, () => loadList(resolved), resolved.now());
  if (!loaded) return { available: false, reason: "upstream", data: null };
  const q = query.trim().toLowerCase();
  const matched = loaded.value
    .map((coin) => ({ coin, rank: matchRank(coin, q) }))
    .filter((row) => row.rank < 99)
    .sort((a, b) => a.rank - b.rank || a.coin.symbol.localeCompare(b.coin.symbol) || a.coin.name.localeCompare(b.coin.name));
  return {
    available: true,
    stale: loaded.stale,
    data: {
      coins: matched.slice(0, 50).map((row) => row.coin),
      total: loaded.value.length,
      matches: matched.length,
    },
  };
}

function matchRank(coin: CoinRef, query: string): number {
  if (!query) return 99;
  const symbol = coin.symbol.toLowerCase();
  const name = coin.name.toLowerCase();
  const id = coin.id.toLowerCase();
  if (symbol === query || id === query) return 0;
  if (symbol.startsWith(query) || id.startsWith(query) || name.startsWith(query)) return 1;
  if (symbol.includes(query) || id.includes(query) || name.includes(query)) return 2;
  return 99;
}

export async function getPrices(ids: string[], deps?: MarketDeps): Promise<MarketPayload<{ prices: Record<string, number> }>> {
  const resolved = depsOf(deps);
  if (!coingeckoEndpoint(resolved.env)) return { available: false, reason: "missing_key", data: null };
  const now = resolved.now();
  const prices: Record<string, number> = {};
  const missing: string[] = [];
  for (const id of ids) {
    const hit = cache.get(`price:${id}`);
    if (hit && hit.freshUntil > now && typeof hit.value === "number") prices[id] = hit.value;
    else missing.push(id);
  }
  if (missing.length === 0) return { available: true, data: { prices } };
  try {
    const body = await cgFetch(`/simple/price?vs_currencies=usd&ids=${missing.map(encodeURIComponent).join(",")}`, resolved);
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new UpstreamError(502);
    for (const id of missing) {
      const row = (body as Record<string, { usd?: unknown }>)[id];
      const price = num(row?.usd);
      if (price == null) continue;
      cache.set(`price:${id}`, { value: price, freshUntil: now + TTL_QUOTE });
      prices[id] = price;
    }
  } catch {
    let stale = false;
    for (const id of missing) {
      const hit = cache.get(`price:${id}`);
      if (hit && typeof hit.value === "number") {
        prices[id] = hit.value;
        stale = true;
      }
    }
    if (Object.keys(prices).length === 0) return { available: false, reason: "upstream", data: null };
    return { available: true, stale, data: { prices } };
  }
  if (Object.keys(prices).length === 0) return { available: false, reason: "upstream", data: null };
  return { available: true, data: { prices } };
}

export async function getOverview(deps?: MarketDeps): Promise<MarketPayload<{ global: GlobalStats | null; trending: TrendingCoin[] }>> {
  const resolved = depsOf(deps);
  if (!coingeckoEndpoint(resolved.env)) return { available: false, reason: "missing_key", data: null };
  const now = resolved.now();
  const global = await cached("global", TTL_QUOTE, async () => normalizeGlobal(await cgFetch("/global", resolved)), now);
  const trending = await cached("trending", TTL_QUOTE, async () => normalizeTrending(await cgFetch("/search/trending", resolved)), now);
  if (!global && !trending) return { available: false, reason: "upstream", data: null };
  return {
    available: true,
    stale: Boolean(global?.stale || trending?.stale),
    data: { global: global?.value ?? null, trending: trending?.value ?? [] },
  };
}

function normalizeGlobal(body: unknown): GlobalStats {
  const data = (body as { data?: Record<string, unknown> } | null)?.data;
  if (!data) throw new UpstreamError(502);
  const caps = data.total_market_cap as Record<string, unknown> | undefined;
  const volumes = data.total_volume as Record<string, unknown> | undefined;
  const dominance = data.market_cap_percentage as Record<string, unknown> | undefined;
  const marketCap = num(caps?.usd);
  const volume = num(volumes?.usd);
  if (marketCap == null || volume == null) throw new UpstreamError(502);
  return {
    active: num(data.active_cryptocurrencies) ?? 0,
    marketCap,
    volume,
    change24h: num(data.market_cap_change_percentage_24h_usd),
    btcDominance: num(dominance?.btc),
    ethDominance: num(dominance?.eth),
  };
}

function normalizeTrending(body: unknown): TrendingCoin[] {
  const coins = (body as { coins?: unknown } | null)?.coins;
  if (!Array.isArray(coins)) throw new UpstreamError(502);
  const out: TrendingCoin[] = [];
  for (const row of coins) {
    const item = (row as { item?: Record<string, unknown> } | null)?.item;
    if (!item || typeof item.id !== "string") continue;
    const id = typeof item.coin_id === "string" ? item.coin_id : item.id;
    const change = (item.data as { price_change_percentage_24h?: { usd?: unknown } } | undefined)?.price_change_percentage_24h;
    out.push({
      id,
      symbol: String(item.symbol ?? ""),
      name: String(item.name ?? id),
      rank: num(item.market_cap_rank),
      change24h: num(change?.usd),
    });
  }
  return out;
}

export const CHART_DAYS = [1, 7, 30, 90, 365] as const;
export type ChartDays = (typeof CHART_DAYS)[number];

export interface ChartPoint {
  t: number;
  p: number;
}

export function parseChartDays(value: string | null): ChartDays | null {
  const days = Number(value ?? "7");
  return (CHART_DAYS as readonly number[]).includes(days) ? (days as ChartDays) : null;
}

export async function getMarketChart(
  id: string,
  days: ChartDays,
  deps?: MarketDeps,
): Promise<MarketPayload<{ id: string; days: ChartDays; prices: ChartPoint[] }>> {
  const resolved = depsOf(deps);
  if (!coingeckoEndpoint(resolved.env)) return { available: false, reason: "missing_key", data: null };
  const ttl = days <= 7 ? TTL_QUOTE : 5 * 60_000;
  const loaded = await cached(
    `chart:${id}:${days}`,
    ttl,
    async () => {
      const body = await cgFetch(
        `/coins/${encodeURIComponent(id)}/market_chart?vs_currency=usd&days=${days}`,
        resolved,
      );
      const rows = (body as { prices?: unknown } | null)?.prices;
      if (!Array.isArray(rows)) throw new UpstreamError(502);
      const prices: ChartPoint[] = [];
      for (const row of rows) {
        if (!Array.isArray(row) || row.length < 2) continue;
        const t = num(row[0]);
        const p = num(row[1]);
        if (t == null || p == null) continue;
        prices.push({ t, p });
      }
      return downsampleChart(prices, 480);
    },
    resolved.now(),
  );
  if (!loaded) return { available: false, reason: "upstream", data: null };
  return { available: true, stale: loaded.stale, data: { id, days, prices: loaded.value } };
}

function downsampleChart(points: ChartPoint[], max: number): ChartPoint[] {
  if (points.length <= max) return points;
  const out: ChartPoint[] = [];
  for (let i = 0; i < max; i += 1) {
    out.push(points[Math.round((i * (points.length - 1)) / (max - 1))]!);
  }
  return out;
}

export async function getCoinsByIds(ids: string[], deps?: MarketDeps): Promise<MarketPayload<{ coins: MarketCoin[] }>> {
  const resolved = depsOf(deps);
  if (!coingeckoEndpoint(resolved.env)) return { available: false, reason: "missing_key", data: null };
  const unique = [...new Set(ids.map((id) => id.trim().toLowerCase()).filter(Boolean))];
  if (unique.length === 0 || unique.length > 20 || unique.some((id) => !/^[a-z0-9-]{1,80}$/.test(id))) {
    return { available: false, reason: "upstream", data: null };
  }
  const loaded = await cached(
    `coins:${unique.join(",")}`,
    TTL_QUOTE,
    async () => {
      const body = await cgFetch(`/coins/markets?${marketsQuery}&ids=${unique.map(encodeURIComponent).join(",")}`, resolved);
      if (!Array.isArray(body)) throw new UpstreamError(502);
      const coins = body.map(asMarketCoin).filter((coin): coin is MarketCoin => coin != null);
      const order = new Map(unique.map((id, index) => [id, index]));
      coins.sort((a, b) => (order.get(a.id) ?? 99) - (order.get(b.id) ?? 99));
      return coins;
    },
    resolved.now(),
  );
  if (!loaded) return { available: false, reason: "upstream", data: null };
  return { available: true, stale: loaded.stale, data: { coins: loaded.value } };
}

function coinImage(image: unknown): string {
  if (typeof image === "string") return image;
  if (!image || typeof image !== "object") return "";
  const row = image as { small?: unknown; large?: unknown; thumb?: unknown };
  if (typeof row.small === "string") return row.small;
  if (typeof row.large === "string") return row.large;
  if (typeof row.thumb === "string") return row.thumb;
  return "";
}

export function parseSolanaContract(body: unknown): SolanaAsset {
  if (!body || typeof body !== "object") throw new UpstreamError(502);
  const coin = body as Record<string, unknown>;
  if (typeof coin.id !== "string" || typeof coin.symbol !== "string") throw new UpstreamError(502);
  const market = coin.market_data as Record<string, unknown> | undefined;
  const price = num((market?.current_price as Record<string, unknown> | undefined)?.usd);
  const platforms = coin.detail_platforms as Record<string, { decimal_place?: unknown }> | undefined;
  const decimals = platforms?.solana?.decimal_place;
  return {
    id: coin.id,
    symbol: coin.symbol,
    name: typeof coin.name === "string" ? coin.name : coin.id,
    image: coinImage(coin.image),
    price,
    change24h: num(market?.price_change_percentage_24h),
    marketCap: num((market?.market_cap as Record<string, unknown> | undefined)?.usd),
    volume: num((market?.total_volume as Record<string, unknown> | undefined)?.usd),
    decimals: typeof decimals === "number" && Number.isInteger(decimals) ? decimals : null,
  };
}

export async function getSolanaContract(mint: string, deps?: MarketDeps): Promise<MarketPayload<{ coin: SolanaAsset | null }>> {
  const resolved = depsOf(deps);
  const endpoint = coingeckoEndpoint(resolved.env);
  if (!endpoint) return { available: false, reason: "missing_key", data: null };
  const loaded = await cached(
    `solana-contract:${mint}`,
    TTL_QUOTE,
    async () => {
      const headers = new Headers({ accept: "application/json" });
      headers.set(endpoint.header, endpoint.key);
      let response: Response;
      try {
        response = await resolved.fetch(`${endpoint.base}/coins/solana/contract/${encodeURIComponent(mint)}`, { headers });
      } catch {
        throw new UpstreamError(0);
      }
      if (response.status === 404) return null;
      if (!response.ok) throw new UpstreamError(response.status);
      return parseSolanaContract(await response.json());
    },
    resolved.now(),
  );
  if (!loaded) return { available: false, reason: "upstream", data: null };
  return { available: true, stale: loaded.stale, data: { coin: loaded.value } };
}

export function parseMarketPage(value: string | null): number | null {
  if (value == null || value === "") return 1;
  if (!/^\d+$/.test(value)) return null;
  const page = Number(value);
  if (page < 1 || page > 500) return null;
  return page;
}

export function parseCoinIds(value: string | null): string[] | null {
  if (!value?.trim()) return [];
  const ids = [...new Set(value.split(",").map((part) => part.trim().toLowerCase()).filter(Boolean))];
  if (ids.length > 40) return null;
  if (ids.some((id) => !/^[a-z0-9-]{1,80}$/.test(id))) return null;
  return ids;
}
