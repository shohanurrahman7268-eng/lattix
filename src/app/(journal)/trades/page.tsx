"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useJournal } from "@/lib/client/journal";
import { useCoinPrices } from "@/lib/client/prices";
import { formatR, formatSignedMoney, formatWhen, pnlClass } from "@/lib/format";
import { useI18n, useTitle } from "@/lib/i18n";
import { coinIdForTrade } from "@/lib/market/resolve";
import { tradeMath, unrealizedPnl } from "@/lib/trades/pnl";
import { isSolanaDevnetTrade, isSolanaTrade } from "@/lib/solana/journal";
import { isTestnetTrade } from "@/lib/testnet/journal";

export default function TradesPage() {
  const { copy } = useI18n();
  const { trades, loading } = useJournal();
  useTitle(copy.nav.trades);
  const [filter, setFilter] = useState<"all" | "open" | "closed" | "testnet" | "solana">("all");
  const [query, setQuery] = useState("");
  const { prices } = useCoinPrices(
    trades.filter((trade) => tradeMath(trade).status === "open").map((trade) => coinIdForTrade(trade) ?? "").filter(Boolean),
  );
  const visible = useMemo(() => {
    return trades.filter((trade) => {
      const math = tradeMath(trade);
      if (filter === "testnet" && !isTestnetTrade(trade)) return false;
      if (filter === "solana" && !isSolanaTrade(trade)) return false;
      if ((filter === "open" || filter === "closed") && math.status !== filter) return false;
      const haystack = `${trade.asset} ${trade.strategy}`.toLowerCase();
      return haystack.includes(query.trim().toLowerCase());
    });
  }, [filter, query, trades]);

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-display text-4xl">{copy.nav.trades}</h1>
        <Link href="/trades/new" className="btn btn-primary">
          {copy.trade.new}
        </Link>
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        {(["all", "open", "closed", "testnet", "solana"] as const).map((item) => (
          <button key={item} type="button" className={`btn ${filter === item ? "btn-primary" : "btn-ghost"}`} onClick={() => setFilter(item)}>
            {item === "all" ? copy.trade.all : item === "open" ? copy.dashboard.open : item === "closed" ? copy.dashboard.closed : item === "testnet" ? copy.trade.testnet : copy.trade.solana}
          </button>
        ))}
        <input
          className="min-h-12 min-w-48 flex-1 rounded-full border border-line bg-panel px-4 text-base"
          placeholder={copy.trade.search}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      {loading ? <p className="text-muted">{copy.common.loading}</p> : null}
      {!loading && visible.length === 0 ? <p className="text-muted">{copy.trade.none}</p> : null}
      <ul className="grid gap-3">
        {visible.map((trade) => {
          const math = tradeMath(trade);
          const id = coinIdForTrade(trade);
          const live = math.status === "open" && id && prices[id] ? unrealizedPnl(trade, prices[id]) : null;
          return (
            <li key={trade.id}>
              <Link href={`/trades/${trade.id}`} className="card grid gap-2 no-underline md:grid-cols-[1.2fr_0.8fr_0.8fr_auto] md:items-center">
                <div>
                  <p className="flex flex-wrap items-center gap-2 font-display text-xl">
                    {trade.asset}
                    {isTestnetTrade(trade) ? <span className="testnet-badge">{copy.trade.testnet}</span> : null}
                    {isSolanaTrade(trade) ? (
                      <span className={isSolanaDevnetTrade(trade) ? "solana-devnet-badge" : "solana-badge"}>
                        {isSolanaDevnetTrade(trade) ? `${copy.trade.solana} Devnet` : copy.trade.solana}
                      </span>
                    ) : null}
                  </p>
                  <p className="text-base text-muted">
                    {trade.side === "long" ? copy.trade.long : copy.trade.short} · {trade.market === "spot" ? copy.trade.spot : copy.trade.futures} · {trade.strategy || copy.dashboard.untagged}
                  </p>
                </div>
                <p className="text-base text-muted">{formatWhen(trade.openedAt)}</p>
                <p className={`stat-value text-2xl ${pnlClass(live?.pnl ?? math.pnl)}`}>
                  {live ? formatSignedMoney(live.pnl) : math.pnl == null ? copy.dashboard.open : formatSignedMoney(math.pnl)}
                  {live ? <span className="ml-2 text-base text-muted">{copy.dashboard.live}</span> : null}
                </p>
                <p className="text-base text-muted">{formatR(math.rMultiple)}</p>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
