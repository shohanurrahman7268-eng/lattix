import type { Trade, TradeMath } from "@/lib/trades/types";

/**
 * Size is the position quantity in the base asset (0.1 BTC, 10 AAPL, 10000 EUR).
 * Notional = entry × size. Margin = notional / leverage.
 * Long P&L  = (exit − entry) × size − fees
 * Short P&L = (entry − exit) × size − fees
 * P&L % is return on margin, so leverage shows up in the percentage.
 * R = P&L / (|entry − stop| × size). Open trades have no realized P&L.
 */
export function tradeMath(trade: Pick<
  Trade,
  "side" | "entry" | "exit" | "size" | "leverage" | "fees" | "stopLoss" | "closedAt"
>): TradeMath {
  const leverage = trade.leverage >= 1 ? trade.leverage : 1;
  const notional = trade.entry * trade.size;
  const margin = notional / leverage;
  const closed = trade.exit != null && trade.closedAt != null;
  if (!closed || trade.exit == null) {
    return { status: "open", pnl: null, pnlPct: null, rMultiple: null, notional, margin };
  }
  const gross =
    trade.side === "long" ? (trade.exit - trade.entry) * trade.size : (trade.entry - trade.exit) * trade.size;
  const pnl = gross - trade.fees;
  const pnlPct = margin > 0 ? (pnl / margin) * 100 : null;
  let rMultiple: number | null = null;
  if (trade.stopLoss != null) {
    const risk = Math.abs(trade.entry - trade.stopLoss) * trade.size;
    if (risk > 0) rMultiple = pnl / risk;
  }
  return { status: "closed", pnl, pnlPct, rMultiple, notional, margin };
}
