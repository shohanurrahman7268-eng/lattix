"use client";

import Link from "next/link";
import { useState } from "react";
import { EquityChart, Heatmap, PnlBars } from "@/components/charts";
import { useJournal } from "@/lib/client/journal";
import { useCoinPrices } from "@/lib/client/prices";
import { formatPct, formatSignedMoney, pnlClass } from "@/lib/format";
import { coinIdForTrade } from "@/lib/market/resolve";
import { useI18n, useTitle } from "@/lib/i18n";
import { tradeMath, unrealizedPnl } from "@/lib/trades/pnl";
import { practiceTrades } from "@/lib/trades/practice";
import { computeStats } from "@/lib/trades/stats";
import type { Trade } from "@/lib/trades/types";
import { useSession } from "@/lib/client/session";

export default function DashboardPage() {
  const { copy } = useI18n();
  const { trades, loading, error, importTrades } = useJournal();
  const { user } = useSession();
  useTitle(copy.dashboard.title);
  const stats = computeStats(trades);
  const openCrypto = trades.filter((trade) => trade.assetClass === "crypto" && tradeMath(trade).status === "open");
  const { prices, available } = useCoinPrices(openCrypto.map((trade) => coinIdForTrade(trade) ?? "").filter(Boolean));
  const live = openCrypto.reduce(
    (sum, trade) => {
      const id = coinIdForTrade(trade);
      const mark = id ? prices[id] : undefined;
      const pnl = mark ? unrealizedPnl(trade, mark) : null;
      return pnl ? { pnl: sum.pnl + pnl.pnl, count: sum.count + 1 } : sum;
    },
    { pnl: 0, count: 0 },
  );
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function loadPractice() {
    setBusy(true);
    setMessage("");
    try {
      const rows: Trade[] = practiceTrades().map((trade) => ({ ...trade, id: crypto.randomUUID() }));
      const inserted = await importTrades(rows);
      setMessage(String(inserted));
    } catch (err) {
      setMessage(err instanceof Error ? err.message : copy.common.error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <section className="card">
        <p className="text-base text-muted">{copy.dashboard.total}</p>
        <p className={`stat-value mt-2 text-4xl ${pnlClass(stats.totalPnl)}`}>{formatSignedMoney(stats.totalPnl)}</p>
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Link href="/trade" className="quick-action">
            {copy.nav.trade}
            <span>Swap</span>
          </Link>
          <Link href="/market" className="quick-action">
            {copy.nav.market}
            <span>Prices</span>
          </Link>
          <Link href="/trades" className="quick-action">
            {copy.nav.trades}
            <span>Journal</span>
          </Link>
          <Link href="/security" className="quick-action">
            {copy.nav.security}
            <span>Vault</span>
          </Link>
        </div>
      </section>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-4xl font-bold">{copy.dashboard.title}</h1>
        <Link href="/trades/new" className="btn btn-primary">
          {copy.trade.new}
        </Link>
      </div>
      {user && !user.totpEnabled ? <p className="ok-banner">{copy.dashboard.totp}</p> : null}
      {error ? <p className="alert">{error}</p> : null}
      {loading ? <p className="text-muted">{copy.common.loading}</p> : null}
      {stats.closedCount === 0 && !loading ? (
        <section className="card">
          <p className="leading-7 text-muted">{copy.dashboard.empty}</p>
          <button type="button" className="btn btn-ghost mt-4" disabled={busy} onClick={() => void loadPractice()}>
            {busy ? copy.auth.working : copy.dashboard.practice}
          </button>
          {message ? <p className="mt-3 text-base text-muted">{message}</p> : null}
        </section>
      ) : null}
      {openCrypto.length > 0 ? (
        <section className="card">
          <p className="text-base text-muted">{copy.dashboard.openPnl}</p>
          <p className={`stat-value mt-2 ${pnlClass(live.count ? live.pnl : null)}`}>
            {live.count ? formatSignedMoney(live.pnl) : available ? "—" : copy.market.unavailable}
          </p>
          <p className="mt-1 text-base text-muted">
            {copy.dashboard.live} · {live.count}/{openCrypto.length}
          </p>
        </section>
      ) : null}
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label={copy.dashboard.total} value={formatSignedMoney(stats.totalPnl)} className={pnlClass(stats.totalPnl)} />
        <Stat label={copy.dashboard.winRate} value={formatPct(stats.winRate)} />
        <Stat label={copy.dashboard.profitFactor} value={Number.isFinite(stats.profitFactor) ? stats.profitFactor.toFixed(2) : "∞"} />
        <Stat
          label={copy.dashboard.drawdown}
          value={formatSignedMoney(-stats.maxDrawdown)}
          hint={stats.maxDrawdownPct == null ? undefined : formatPct(stats.maxDrawdownPct)}
        />
        <Stat label={copy.dashboard.avgWin} value={formatSignedMoney(stats.averageWin)} className="text-ok" />
        <Stat label={copy.dashboard.avgLoss} value={formatSignedMoney(stats.averageLoss)} className="text-danger" />
        <Stat label={copy.dashboard.expectancy} value={formatSignedMoney(stats.expectancy)} className={pnlClass(stats.expectancy)} />
        <Stat label={`${copy.dashboard.closed} / ${copy.dashboard.open}`} value={`${stats.closedCount} / ${stats.openCount}`} />
      </section>
      <section className="card">
        <h2 className="text-2xl font-bold">{copy.dashboard.equity}</h2>
        <div className="mt-3">
          <EquityChart points={stats.equity} />
        </div>
      </section>
      <section className="grid gap-4 lg:grid-cols-2">
        <article className="card">
          <h2 className="mb-4 text-2xl font-bold">{copy.dashboard.byAsset}</h2>
          <PnlBars rows={stats.byAsset} />
        </article>
        <article className="card">
          <h2 className="mb-4 text-2xl font-bold">{copy.dashboard.byStrategy}</h2>
          <PnlBars rows={stats.byStrategy.map((row) => ({ ...row, name: row.name === "Untagged" ? copy.dashboard.untagged : row.name }))} />
        </article>
        <article className="card">
          <h2 className="mb-4 text-2xl font-bold">{copy.dashboard.byDay}</h2>
          <PnlBars rows={stats.byWeekday.map((row, index) => ({ ...row, name: copy.weekdays[index] ?? row.name }))} />
        </article>
        <article className="card">
          <h2 className="mb-4 text-2xl font-bold">{copy.dashboard.heat}</h2>
          <Heatmap daily={stats.daily} labels={copy.weekdays} />
        </article>
      </section>
      <p className="text-base leading-7 text-muted">{copy.dashboard.formula}</p>
    </div>
  );
}

function Stat({ label, value, hint, className }: { label: string; value: string; hint?: string; className?: string }) {
  return (
    <article className="card">
      <p className="text-base text-muted">{label}</p>
      <p className={`stat-value mt-2 ${className ?? ""}`}>{value}</p>
      {hint ? <p className="mt-1 text-base text-muted">{hint}</p> : null}
    </article>
  );
}
