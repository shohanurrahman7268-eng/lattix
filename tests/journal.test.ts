import { describe, expect, it } from "vitest";
import { csvToTrades, tradesToCsv } from "@/lib/trades/csv";
import { tradeMath } from "@/lib/trades/pnl";
import { practiceTrades } from "@/lib/trades/practice";
import { computeStats } from "@/lib/trades/stats";
import { tradeSchema, type Trade } from "@/lib/trades/types";

function trade(partial: Partial<Trade> & Pick<Trade, "id" | "side" | "entry" | "exit" | "size">): Trade {
  return {
    asset: "BTC/USDT",
    assetClass: "crypto",
    market: "futures",
    leverage: 1,
    fees: 0,
    stopLoss: null,
    takeProfit: null,
    openedAt: "2026-03-02T10:00:00.000Z",
    closedAt: partial.exit == null ? null : "2026-03-02T15:00:00.000Z",
    strategy: "breakout",
    emotion: "calm",
    mistake: "",
    notes: "",
    screenshot: null,
    ...partial,
  };
}

describe("pnl", () => {
  it("calculates long, short, fees, leverage, and R", () => {
    const long = tradeMath(trade({ id: "1", side: "long", entry: 100, exit: 110, size: 2, fees: 5, stopLoss: 90, leverage: 1 }));
    expect(long.pnl).toBe(15);
    expect(long.pnlPct).toBeCloseTo(7.5);
    expect(long.rMultiple).toBeCloseTo(15 / 20);

    const leveraged = tradeMath(trade({ id: "2", side: "long", entry: 100, exit: 110, size: 2, leverage: 5, fees: 0 }));
    expect(leveraged.pnl).toBe(20);
    expect(leveraged.margin).toBe(40);
    expect(leveraged.pnlPct).toBeCloseTo(50);

    const short = tradeMath(trade({ id: "3", side: "short", entry: 100, exit: 90, size: 1, fees: 2, stopLoss: 110 }));
    expect(short.pnl).toBe(8);
    expect(short.rMultiple).toBeCloseTo(0.8);

    const open = tradeMath(trade({ id: "4", side: "long", entry: 100, exit: null, size: 1, closedAt: null }));
    expect(open.status).toBe("open");
    expect(open.pnl).toBeNull();
    expect(open.rMultiple).toBeNull();
  });
});

describe("stats", () => {
  it("computes win rate, profit factor, and max drawdown from closed trades", () => {
    const trades = [
      trade({ id: "a", side: "long", entry: 100, exit: 130, size: 1, closedAt: "2026-03-02T15:00:00.000Z", asset: "BTC/USDT", strategy: "breakout" }),
      trade({ id: "b", side: "long", entry: 100, exit: 80, size: 1, closedAt: "2026-03-03T15:00:00.000Z", asset: "ETH/USDT", strategy: "fade" }),
      trade({ id: "c", side: "long", entry: 100, exit: 110, size: 1, closedAt: "2026-03-04T15:00:00.000Z", asset: "BTC/USDT", strategy: "breakout" }),
      trade({ id: "d", side: "long", entry: 50, exit: null, size: 1, closedAt: null }),
    ];
    const stats = computeStats(trades, new Date("2026-03-10T12:00:00.000Z"));
    expect(stats.closedCount).toBe(3);
    expect(stats.openCount).toBe(1);
    expect(stats.totalPnl).toBe(20);
    expect(stats.winRate).toBeCloseTo(2 / 3);
    expect(stats.averageWin).toBe(20);
    expect(stats.averageLoss).toBe(-20);
    expect(stats.profitFactor).toBeCloseTo(2);
    expect(stats.maxDrawdown).toBe(20);
    expect(stats.byAsset[0]?.name).toBe("BTC/USDT");
    expect(stats.byAsset.find((row) => row.name === "BTC/USDT")?.pnl).toBe(40);
    expect(stats.equity.at(-1)?.equity).toBe(20);
  });
});

describe("practice trades", () => {
  it("passes the same validation as a hand-entered trade", () => {
    for (const trade of practiceTrades(new Date("2026-06-01T12:00:00.000Z"))) {
      expect(tradeSchema.safeParse({ ...trade, id: crypto.randomUUID() }).success).toBe(true);
    }
  });
});

describe("csv", () => {
  it("round-trips quotes, commas, and buy/sell aliases", () => {
    const original = trade({
      id: crypto.randomUUID(),
      side: "short",
      entry: 10,
      exit: 8,
      size: 3,
      notes: 'said "wait", then entered',
      strategy: "news, london",
    });
    const csv = tradesToCsv([original]);
    const parsed = csvToTrades(csv);
    expect(parsed.errors).toEqual([]);
    expect(parsed.trades[0]).toMatchObject({
      asset: original.asset,
      side: "short",
      entry: 10,
      exit: 8,
      size: 3,
      notes: original.notes,
      strategy: original.strategy,
    });

    const aliased = csvToTrades("pair,direction,entry,qty,exit,opened_at\nEUR/USD,buy,1.08,10000,1.09,2026-04-01T09:00:00Z\n");
    expect(aliased.errors).toEqual([]);
    expect(aliased.trades[0]?.side).toBe("long");
    expect(aliased.trades[0]?.assetClass).toBe("crypto");
  });

  it("reports a bad row without dropping the good one", () => {
    const result = csvToTrades("asset,entry,size\nBTC/USDT,100,1\nETH/USDT,nope,1\n");
    expect(result.trades).toHaveLength(1);
    expect(result.errors[0]?.line).toBe(3);
  });
});
