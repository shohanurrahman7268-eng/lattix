"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { useJournal } from "@/lib/client/journal";
import { useCoinPrices } from "@/lib/client/prices";
import { formatPrice, formatR, formatSignedMoney, formatSignedPct, formatWhen, pnlClass } from "@/lib/format";
import { useI18n, useTitle } from "@/lib/i18n";
import { coinIdForTrade } from "@/lib/market/resolve";
import { tradeMath, unrealizedPnl } from "@/lib/trades/pnl";
import { solanaExplorerLinks } from "@/lib/solana/chains";
import { isSolanaDevnetTrade, isSolanaTrade } from "@/lib/solana/journal";
import { isTestnetTrade } from "@/lib/testnet/journal";

export default function TradeDetailPage() {
  const params = useParams<{ id: string }>();
  const { copy } = useI18n();
  const { trades, remove } = useJournal();
  const router = useRouter();
  const trade = trades.find((item) => item.id === params.id);
  useTitle(trade?.asset ?? copy.nav.trades);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");

  const markId = trade ? coinIdForTrade(trade) : null;
  const open = Boolean(trade && tradeMath(trade).status === "open");
  const { prices } = useCoinPrices(open && markId ? [markId] : []);
  if (!trade) return <p className="text-muted">{copy.common.loading}</p>;
  const math = tradeMath(trade);
  const mark = markId ? prices[markId] : undefined;
  const live = math.status === "open" && mark ? unrealizedPnl(trade, mark) : null;
  const emotion = copy.emotions[trade.emotion as keyof typeof copy.emotions] ?? trade.emotion;
  const mistake = copy.mistakes[trade.mistake as keyof typeof copy.mistakes] ?? trade.mistake;
  const chainLinks = solanaExplorerLinks(trade.notes);

  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/trades" className="text-base text-muted">
        ← {copy.trade.back}
      </Link>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex flex-wrap items-center gap-3 font-display text-4xl">
            {trade.asset}
            {isTestnetTrade(trade) ? <span className="testnet-badge">{copy.trade.testnet}</span> : null}
            {isSolanaTrade(trade) ? (
              <span className={isSolanaDevnetTrade(trade) ? "solana-devnet-badge" : "solana-badge"}>
                {isSolanaDevnetTrade(trade) ? `${copy.trade.solana} Devnet` : copy.trade.solana}
              </span>
            ) : null}
          </h1>
          <p className="mt-1 text-muted">
            {trade.side === "long" ? copy.trade.long : copy.trade.short} · {trade.market} · {trade.assetClass}
          </p>
        </div>
        <div className="text-right">
          <p className={`stat-value ${pnlClass(live?.pnl ?? math.pnl)}`}>
            {live ? formatSignedMoney(live.pnl) : math.pnl == null ? copy.dashboard.open : formatSignedMoney(math.pnl)}
          </p>
          {live && mark ? (
            <p className="text-base text-muted">
              {copy.dashboard.live} · {copy.market.mark} ${formatPrice(mark)}
            </p>
          ) : null}
        </div>
      </div>
      <dl className="card mt-5 grid gap-4 sm:grid-cols-2">
        <Item label={copy.trade.entry} value={formatPrice(trade.entry)} />
        <Item label={copy.trade.exit} value={trade.exit == null ? "—" : formatPrice(trade.exit)} />
        <Item label={copy.trade.size} value={String(trade.size)} />
        <Item label={copy.trade.leverage} value={`${trade.leverage}×`} />
        <Item label={copy.trade.fees} value={formatPrice(trade.fees)} />
        <Item label={copy.trade.stop} value={trade.stopLoss == null ? "—" : formatPrice(trade.stopLoss)} />
        <Item label={copy.trade.take} value={trade.takeProfit == null ? "—" : formatPrice(trade.takeProfit)} />
        <Item label="R" value={formatR(math.rMultiple)} />
        <Item label="%" value={math.pnlPct == null ? "—" : formatSignedPct(math.pnlPct)} />
        <Item label={copy.trade.opened} value={formatWhen(trade.openedAt)} />
        <Item label={copy.trade.closedAt} value={trade.closedAt ? formatWhen(trade.closedAt) : "—"} />
        <Item label={copy.trade.strategy} value={trade.strategy || "—"} />
        <Item label={copy.trade.emotion} value={emotion || "—"} />
        <Item label={copy.trade.mistake} value={mistake || "—"} />
      </dl>
      {trade.notes ? <p className="card mt-4 leading-7">{trade.notes}</p> : null}
      {chainLinks.solscan ? (
        <p className="mt-3 flex flex-wrap gap-4">
          <a className="text-base font-semibold text-mint" href={chainLinks.solscan} target="_blank" rel="noreferrer">
            {copy.swap.solscan}
          </a>
          {chainLinks.explorer ? (
            <a className="text-base font-semibold text-mint" href={chainLinks.explorer} target="_blank" rel="noreferrer">
              {copy.swap.solanaExplorer}
            </a>
          ) : null}
        </p>
      ) : null}
      {trade.screenshot ? (
        // Data URLs are created in this browser from the decrypted trade.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={trade.screenshot} alt="" className="mt-4 max-h-96 rounded-2xl border border-line" />
      ) : null}
      <div className="mt-5 flex flex-wrap gap-2">
        <Link href={`/trades/${trade.id}/edit`} className="btn btn-ghost">
          {copy.trade.edit}
        </Link>
        {!confirming ? (
          <button type="button" className="btn btn-danger" onClick={() => setConfirming(true)}>
            {copy.trade.remove}
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-danger"
            onClick={() => {
              void remove(trade.id)
                .then(() => router.push("/trades"))
                .catch((err: unknown) => setError(err instanceof Error ? err.message : copy.common.error));
            }}
          >
            {copy.trade.confirm}
          </button>
        )}
      </div>
      {error ? <p className="alert mt-4">{error}</p> : null}
    </div>
  );
}

function Item({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-base text-muted">{label}</dt>
      <dd className="mt-1">{value}</dd>
    </div>
  );
}
