import { afterEach, describe, expect, it, vi } from "vitest";
import { GET as marketsRoute } from "@/app/api/market/markets/route";
import { GET as pricesRoute } from "@/app/api/market/prices/route";
import { GET as tickerRoute } from "@/app/api/market/ticker/route";
import { coinIdForTrade } from "@/lib/market/resolve";
import { getMarketChart, getMarkets, getPrices, getTicker, resetMarketCache, searchCoins } from "@/lib/server/coingecko";
import { GET as chartRoute } from "@/app/api/market/chart/route";
import { unrealizedPnl } from "@/lib/trades/pnl";

const secret = "test-coingecko-key";
const routeContext = { params: Promise.resolve({}) };

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function marketRow(id: string, price: number) {
  return {
    id,
    symbol: id.slice(0, 3),
    name: id,
    image: "",
    current_price: price,
    market_cap: price * 10,
    total_volume: price,
    price_change_percentage_24h: 1.5,
    price_change_percentage_7d_in_currency: -2,
    sparkline_in_7d: { price: [price - 1, price, price + 1] },
  };
}

afterEach(() => {
  resetMarketCache();
  delete process.env.COINGECKO_API_KEY;
  delete process.env.COINGECKO_API_PLAN;
});

describe("CoinGecko proxy", () => {
  it("does not call upstream when the key is missing", async () => {
    const fetchMock = vi.fn();
    const result = await getTicker({ fetch: fetchMock, env: {} });
    expect(result).toEqual({ available: false, reason: "missing_key", data: null });
    expect(fetchMock).not.toHaveBeenCalled();
    const response = await tickerRoute(new Request("http://lattix.test/api/market/ticker"), routeContext);
    const body = await response.json();
    expect(body.available).toBe(false);
    expect(JSON.stringify(body)).not.toContain(secret);
  });

  it("uses the pro host by default and the demo host when asked", async () => {
    const fetchMock = vi.fn(async () => jsonResponse([marketRow("bitcoin", 100)]));
    await getTicker({ fetch: fetchMock, env: { COINGECKO_API_KEY: secret } });
    const proCall = fetchMock.mock.calls[0] as unknown as [string, { headers: Headers }];
    expect(proCall[0]).toContain("https://pro-api.coingecko.com/api/v3/coins/markets?");
    expect(proCall[0]).toContain("per_page=250");
    expect(proCall[1].headers.get("x-cg-pro-api-key")).toBe(secret);
    expect(proCall[1].headers.get("x-cg-demo-api-key")).toBeNull();

    resetMarketCache();
    fetchMock.mockClear();
    await getMarkets(2, { fetch: fetchMock, env: { COINGECKO_API_KEY: secret, COINGECKO_API_PLAN: "demo" } });
    const demoCall = fetchMock.mock.calls[0] as unknown as [string, { headers: Headers }];
    expect(demoCall[0]).toContain("https://api.coingecko.com/api/v3/coins/markets?");
    expect(demoCall[0]).toContain("page=2");
    expect(demoCall[0]).toContain("per_page=250");
    expect(demoCall[1].headers.get("x-cg-demo-api-key")).toBe(secret);
  });

  it("caches quotes for 60 seconds and serves the last page if a refresh fails", async () => {
    let now = 1_000;
    const fetchMock = vi.fn(async () => jsonResponse([marketRow("bitcoin", 100)]));
    const env = { COINGECKO_API_KEY: secret };
    const first = await getMarkets(1, { fetch: fetchMock, env, now: () => now });
    expect(first.data?.coins[0]?.price).toBe(100);
    now += 1_000;
    await getMarkets(1, { fetch: fetchMock, env, now: () => now });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    now += 70_000;
    fetchMock.mockImplementation(async () => jsonResponse({ status: { error_message: secret } }, 500));
    const stale = await getMarkets(1, { fetch: fetchMock, env, now: () => now });
    expect(stale.available).toBe(true);
    expect(stale.stale).toBe(true);
    expect(stale.data?.coins[0]?.price).toBe(100);
    expect(JSON.stringify(stale)).not.toContain(secret);
  });

  it("searches the cached full coin list and rejects bad price ids", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes("/coins/list")) {
        return jsonResponse([
          { id: "bitcoin", symbol: "btc", name: "Bitcoin" },
          { id: "ethereum", symbol: "eth", name: "Ethereum" },
          { id: "solana", symbol: "sol", name: "Solana" },
        ]);
      }
      return jsonResponse({}, 500);
    });
    const env = { COINGECKO_API_KEY: secret };
    const found = await searchCoins("eth", { fetch: fetchMock as typeof fetch, env });
    expect(found.data?.coins[0]?.id).toBe("ethereum");
    expect(found.data?.total).toBe(3);
    await searchCoins("btc", { fetch: fetchMock as typeof fetch, env });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const bad = await pricesRoute(new Request("http://lattix.test/api/market/prices?ids=BTC/USDT"), routeContext);
    expect(bad.status).toBe(400);
    const markets = await marketsRoute(new Request("http://lattix.test/api/market/markets?page=0"), routeContext);
    expect(markets.status).toBe(400);
  });

  it("loads a market chart for any coin id and timeframe", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      expect(String(url)).toContain("/coins/solana/market_chart?vs_currency=usd&days=30");
      return jsonResponse({
        prices: [
          [1_700_000_000_000, 10],
          [1_700_086_400_000, 12],
          [1_700_172_800_000, 11],
        ],
      });
    });
    const chart = await getMarketChart("solana", 30, { fetch: fetchMock as typeof fetch, env: { COINGECKO_API_KEY: secret } });
    expect(chart.available).toBe(true);
    expect(chart.data?.prices).toHaveLength(3);
    expect(chart.data?.prices[1]?.p).toBe(12);
    const bad = await chartRoute(new Request("http://lattix.test/api/market/chart?id=bitcoin&days=2"), routeContext);
    expect(bad.status).toBe(400);
    const missing = await getMarketChart("bitcoin", 1, { fetch: fetchMock as typeof fetch, env: {} });
    expect(missing.reason).toBe("missing_key");
  });

  it("falls back when a price lookup fails and never had a cached mark", async () => {
    const fetchMock = vi.fn(async () => jsonResponse({}, 503));
    const result = await getPrices(["bitcoin"], { fetch: fetchMock, env: { COINGECKO_API_KEY: secret } });
    expect(result.available).toBe(false);
    expect(result.reason).toBe("upstream");
  });
});

describe("live marks", () => {
  it("prices an open crypto trade from a coin id or a known symbol, not from stocks", () => {
    expect(coinIdForTrade({ assetClass: "crypto", asset: "ETH/USDT", coinId: null })).toBe("ethereum");
    expect(coinIdForTrade({ assetClass: "crypto", asset: "NEW/USDT", coinId: "bonk" })).toBe("bonk");
    expect(coinIdForTrade({ assetClass: "stock", asset: "AAPL", coinId: "bitcoin" })).toBeNull();
    const pnl = unrealizedPnl(
      { side: "long", entry: 100, size: 0.2, leverage: 2, fees: 1, stopLoss: 95 },
      112,
    );
    expect(pnl?.pnl).toBeCloseTo(1.4);
    expect(pnl?.pnlPct).toBeCloseTo(14);
    expect(pnl?.rMultiple).toBeCloseTo(1.4);
  });
});
