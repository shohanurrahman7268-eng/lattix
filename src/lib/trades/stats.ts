import { tradeMath } from "@/lib/trades/pnl";
import type { Trade } from "@/lib/trades/types";

export interface EquityPoint {
  at: string;
  equity: number;
}

export interface NamedPnl {
  name: string;
  pnl: number;
  trades: number;
}

export interface JournalStats {
  closedCount: number;
  openCount: number;
  totalPnl: number;
  winRate: number;
  wins: number;
  losses: number;
  breakeven: number;
  averageWin: number;
  averageLoss: number;
  profitFactor: number;
  expectancy: number;
  maxDrawdown: number;
  maxDrawdownPct: number | null;
  equity: EquityPoint[];
  byAsset: NamedPnl[];
  byStrategy: NamedPnl[];
  byWeekday: NamedPnl[];
  daily: Map<string, number>;
}

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function weekdayIndex(iso: string): number {
  const date = new Date(iso);
  return (date.getDay() + 6) % 7;
}

function addNamed(map: Map<string, NamedPnl>, name: string, pnl: number) {
  const key = name.trim() || "Untagged";
  const current = map.get(key) ?? { name: key, pnl: 0, trades: 0 };
  current.pnl += pnl;
  current.trades += 1;
  map.set(key, current);
}

export function computeStats(trades: Trade[], now = new Date()): JournalStats {
  const openCount = trades.filter((trade) => tradeMath(trade).status === "open").length;
  const closed = trades
    .map((trade) => ({ trade, math: tradeMath(trade) }))
    .filter((row): row is { trade: Trade; math: ReturnType<typeof tradeMath> & { pnl: number } } => {
      return row.math.status === "closed" && row.math.pnl != null && row.trade.closedAt != null;
    })
    .sort((a, b) => Date.parse(a.trade.closedAt!) - Date.parse(b.trade.closedAt!));

  const pnls = closed.map((row) => row.math.pnl);
  const wins = pnls.filter((pnl) => pnl > 0);
  const losses = pnls.filter((pnl) => pnl < 0);
  const breakeven = pnls.filter((pnl) => pnl === 0);
  const totalPnl = pnls.reduce((sum, pnl) => sum + pnl, 0);
  const grossProfit = wins.reduce((sum, pnl) => sum + pnl, 0);
  const grossLoss = Math.abs(losses.reduce((sum, pnl) => sum + pnl, 0));
  const profitFactor = grossLoss === 0 ? (grossProfit > 0 ? Number.POSITIVE_INFINITY : 0) : grossProfit / grossLoss;

  let equityValue = 0;
  let peak = 0;
  let maxDrawdown = 0;
  let maxDrawdownPct = 0;
  let sawPeak = false;
  const equity: EquityPoint[] = [];
  if (closed[0]?.trade.closedAt) {
    equity.push({
      at: new Date(Date.parse(closed[0].trade.closedAt) - 86_400_000).toISOString(),
      equity: 0,
    });
  }
  for (const row of closed) {
    equityValue += row.math.pnl;
    if (equityValue > peak) peak = equityValue;
    if (peak > 0) sawPeak = true;
    const drawdown = peak - equityValue;
    if (drawdown > maxDrawdown) maxDrawdown = drawdown;
    if (peak > 0) maxDrawdownPct = Math.max(maxDrawdownPct, drawdown / peak);
    equity.push({ at: row.trade.closedAt!, equity: equityValue });
  }
  if (closed.length === 0) equity.length = 0;

  const byAsset = new Map<string, NamedPnl>();
  const byStrategy = new Map<string, NamedPnl>();
  const weekdayBuckets = WEEKDAYS.map((name) => ({ name, pnl: 0, trades: 0 }));
  const daily = new Map<string, number>();

  for (const row of closed) {
    addNamed(byAsset, row.trade.asset, row.math.pnl);
    addNamed(byStrategy, row.trade.strategy, row.math.pnl);
    const index = weekdayIndex(row.trade.closedAt!);
    weekdayBuckets[index]!.pnl += row.math.pnl;
    weekdayBuckets[index]!.trades += 1;
    const day = localDay(row.trade.closedAt!);
    daily.set(day, (daily.get(day) ?? 0) + row.math.pnl);
  }

  const sortNamed = (map: Map<string, NamedPnl>) =>
    [...map.values()].sort((a, b) => Math.abs(b.pnl) - Math.abs(a.pnl));

  return {
    closedCount: closed.length,
    openCount,
    totalPnl,
    winRate: pnls.length ? wins.length / pnls.length : 0,
    wins: wins.length,
    losses: losses.length,
    breakeven: breakeven.length,
    averageWin: wins.length ? grossProfit / wins.length : 0,
    averageLoss: losses.length ? losses.reduce((sum, pnl) => sum + pnl, 0) / losses.length : 0,
    profitFactor,
    expectancy: pnls.length ? totalPnl / pnls.length : 0,
    maxDrawdown,
    maxDrawdownPct: sawPeak ? maxDrawdownPct : null,
    equity: closed.length ? equity : [],
    byAsset: sortNamed(byAsset),
    byStrategy: sortNamed(byStrategy),
    byWeekday: weekdayBuckets,
    daily,
  };
}

export function localDay(iso: string): string {
  return formatLocalDate(new Date(iso));
}

export function heatmapWeeks(daily: Map<string, number>, weeks = 26, now = new Date()): { date: string; pnl: number }[][] {
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const endWeekday = (end.getDay() + 6) % 7;
  const start = new Date(end);
  start.setDate(end.getDate() - endWeekday - (weeks - 1) * 7);
  const columns: { date: string; pnl: number }[][] = [];
  const cursor = new Date(start);
  for (let week = 0; week < weeks; week += 1) {
    const column: { date: string; pnl: number }[] = [];
    for (let day = 0; day < 7; day += 1) {
      const key = formatLocalDate(cursor);
      const future = cursor.getTime() > end.getTime();
      column.push({ date: key, pnl: future ? Number.NaN : (daily.get(key) ?? 0) });
      cursor.setDate(cursor.getDate() + 1);
    }
    columns.push(column);
  }
  return columns;
}

function formatLocalDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}
