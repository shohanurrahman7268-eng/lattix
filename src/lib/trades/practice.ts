import type { Trade } from "@/lib/trades/types";

function at(now: Date, daysAgo: number, hour: number): string {
  const date = new Date(now);
  date.setDate(date.getDate() - daysAgo);
  date.setHours(hour, 15, 0, 0);
  return date.toISOString();
}

/** Clearly labeled sample rows so the dashboard is visible before the first real fill. */
export function practiceTrades(now = new Date()): Omit<Trade, "id">[] {
  const rows = [
    row("BTC/USDT", "crypto", "futures", "long", 64250, 67110, 0.15, 5, 18, 62800, 68000, 18, 9, "breakout", "calm", "", "Practice data."),
    row("ETH/USDT", "crypto", "futures", "short", 3480, 3615, 1.2, 4, 9, 3590, 3300, 16, 11, "mean reversion", "confident", "early entry", "Practice data."),
    row("SOL/USDT", "crypto", "spot", "long", 148.2, 162.4, 20, 1, 4.5, 140, 170, 14, 10, "breakout", "calm", "", "Practice data."),
    row("BTC/USDT", "crypto", "futures", "long", 66800, 65120, 0.1, 8, 14, 65900, 69000, 12, 8, "trend", "fomo", "oversized", "Practice data."),
    row("EUR/USD", "forex", "spot", "long", 1.0842, 1.0915, 10000, 1, 6, 1.08, 1.095, 11, 15, "london open", "calm", "", "Practice data."),
    row("AAPL", "stock", "spot", "long", 228.4, 221.1, 15, 1, 1.2, 224, 236, 9, 14, "earnings", "fearful", "no stop", "Practice data."),
    row("ETH/USDT", "crypto", "spot", "long", 3320, 3510, 0.8, 1, 3.1, 3200, 3600, 7, 9, "swing", "calm", "", "Practice data."),
    row("SOL/USDT", "crypto", "futures", "short", 171, 158.5, 25, 3, 7, 176, 150, 5, 16, "breakdown", "confident", "", "Practice data."),
    row("BTC/USDT", "crypto", "futures", "short", 70500, 72840, 0.08, 6, 11, 71600, 68000, 3, 13, "fade", "revenge", "revenge trade", "Practice data."),
    row("GBP/USD", "forex", "spot", "short", 1.271, 1.2644, 8000, 1, 5, 1.276, 1.26, 2, 10, "news", "calm", "", "Practice data."),
    row("NVDA", "stock", "spot", "long", 132.5, null, 8, 1, 0, 128, 145, 1, 11, "trend", "confident", "", "Practice data. Still open."),
    row("ETH/USDT", "crypto", "futures", "long", 3560, null, 2, 3, 0, 3480, 3720, 0, 15, "breakout", "calm", "", "Practice data. Still open."),
  ];
  return rows.map((trade, index) => {
    const daysAgo = trade.daysAgo;
    const openedAt = at(now, daysAgo, trade.hour);
    const closedAt = trade.exit == null ? null : at(now, Math.max(daysAgo - 1, 0), Math.min(trade.hour + 5, 20));
    return {
      asset: trade.asset,
      assetClass: trade.assetClass,
      market: trade.market,
      side: trade.side,
      entry: trade.entry,
      exit: trade.exit,
      size: trade.size,
      leverage: trade.leverage,
      fees: trade.fees,
      stopLoss: trade.stopLoss,
      takeProfit: trade.takeProfit,
      openedAt,
      closedAt,
      strategy: trade.strategy,
      emotion: trade.emotion,
      mistake: trade.mistake,
      notes: trade.notes,
      screenshot: null,
    };
  });
}

function row(
  asset: string,
  assetClass: Trade["assetClass"],
  market: Trade["market"],
  side: Trade["side"],
  entry: number,
  exit: number | null,
  size: number,
  leverage: number,
  fees: number,
  stopLoss: number,
  takeProfit: number,
  daysAgo: number,
  hour: number,
  strategy: string,
  emotion: string,
  mistake: string,
  notes: string,
) {
  return { asset, assetClass, market, side, entry, exit, size, leverage, fees, stopLoss, takeProfit, daysAgo, hour, strategy, emotion, mistake, notes };
}
