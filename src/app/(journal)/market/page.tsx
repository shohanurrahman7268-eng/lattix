"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Sparkline } from "@/components/sparkline";
import { formatCompactUsd, formatPrice, formatSignedPct, pnlClass } from "@/lib/format";
import { useI18n, useTitle } from "@/lib/i18n";
import { MARKET_PAGE_SIZE, type CoinRef, type GlobalStats, type MarketCoin, type MarketPayload, type TrendingCoin } from "@/lib/market/types";

export default function MarketPage() {
  const { copy } = useI18n();
  useTitle(copy.market.title);
  const [global, setGlobal] = useState<GlobalStats | null>(null);
  const [trending, setTrending] = useState<TrendingCoin[]>([]);
  const [coins, setCoins] = useState<MarketCoin[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(true);
  const [reason, setReason] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<CoinRef[] | null>(null);
  const [total, setTotal] = useState<number | null>(null);
  const [picked, setPicked] = useState<MarketCoin | null>(null);
  const [jump, setJump] = useState("1");
  const loadingRef = useRef(false);

  async function loadPage(nextPage: number, mode: "replace" | "append") {
    if (loadingRef.current) return;
    loadingRef.current = true;
    setLoading(true);
    try {
      const response = await fetch(`/api/market/markets?page=${nextPage}`);
      const body = (await response.json()) as MarketPayload<{ page: number; coins: MarketCoin[] }>;
      if (!body.available || !body.data) {
        setReason(body.reason ?? "upstream");
        if (mode === "replace") setCoins([]);
        setHasMore(false);
        return;
      }
      setReason(null);
      setPage(nextPage);
      setJump(String(nextPage));
      setHasMore(body.data.coins.length === MARKET_PAGE_SIZE);
      setCoins((current) => (mode === "append" ? [...current, ...body.data!.coins] : body.data!.coins));
    } catch {
      setReason("upstream");
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }

  useEffect(() => {
    void fetch("/api/market/overview")
      .then((response) => response.json() as Promise<MarketPayload<{ global: GlobalStats | null; trending: TrendingCoin[] }>>)
      .then((body) => {
        setGlobal(body.data?.global ?? null);
        setTrending(body.data?.trending ?? []);
      })
      .catch(() => undefined);
    void fetch("/api/market/search?q=")
      .then((response) => response.json() as Promise<MarketPayload<{ coins: CoinRef[]; total: number }>>)
      .then((body) => setTotal(body.data?.total ?? null))
      .catch(() => undefined);
    void loadPage(1, "replace");
  }, []);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 1) {
      setResults(null);
      return;
    }
    const timer = window.setTimeout(() => {
      void fetch(`/api/market/search?q=${encodeURIComponent(q)}`)
        .then((response) => response.json() as Promise<MarketPayload<{ coins: CoinRef[]; total: number }>>)
        .then((body) => {
          setResults(body.data?.coins ?? []);
          if (body.data?.total) setTotal(body.data.total);
          if (!body.available) setReason(body.reason ?? "upstream");
        })
        .catch(() => setResults([]));
    }, 200);
    return () => window.clearTimeout(timer);
  }, [query]);

  async function openCoin(id: string) {
    const response = await fetch(`/api/market/coin?id=${encodeURIComponent(id)}`);
    const body = (await response.json()) as MarketPayload<{ coin: MarketCoin | null }>;
    setPicked(body.data?.coin ?? null);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-4xl">{copy.market.title}</h1>
          <p className="mt-1 text-sm text-muted">
            {copy.market.perPage}
            {total ? ` · ${total.toLocaleString()} ${copy.market.allCoins}` : ""}
          </p>
        </div>
      </div>
      {reason ? <p className="alert">{reason === "missing_key" ? copy.market.missing : copy.market.unavailable}</p> : null}
      {global ? (
        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label={copy.market.globalMcap} value={formatCompactUsd(global.marketCap)} hint={global.change24h == null ? undefined : formatSignedPct(global.change24h)} />
          <Stat label={copy.market.volume} value={formatCompactUsd(global.volume)} />
          <Stat label={copy.market.btcDom} value={global.btcDominance == null ? "—" : `${global.btcDominance.toFixed(1)}%`} />
          <Stat label={copy.market.ethDom} value={global.ethDominance == null ? "—" : `${global.ethDominance.toFixed(1)}%`} />
        </section>
      ) : null}
      {trending.length > 0 ? (
        <section>
          <h2 className="mb-2 text-sm text-muted">{copy.market.trending}</h2>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {trending.map((coin) => (
              <button key={coin.id} type="button" className="btn btn-ghost shrink-0" onClick={() => void openCoin(coin.id)}>
                {coin.symbol.toUpperCase()}
                <span className={pnlClass(coin.change24h)}>{coin.change24h == null ? "" : formatSignedPct(coin.change24h)}</span>
              </button>
            ))}
          </div>
        </section>
      ) : null}
      <div className="field">
        <label htmlFor="coin-search">{copy.market.search}</label>
        <input id="coin-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="bitcoin, ETH, solana" />
      </div>
      {picked ? <CoinCard coin={picked} action={copy.market.useTrade} /> : null}
      {results ? (
        results.length === 0 ? (
          <p className="text-muted">{copy.market.noMatch}</p>
        ) : (
          <ul className="grid gap-2">
            {results.map((coin) => (
              <li key={coin.id} className="card flex flex-wrap items-center justify-between gap-3">
                <button type="button" className="text-left" onClick={() => void openCoin(coin.id)}>
                  <span className="font-medium uppercase">{coin.symbol}</span>
                  <span className="ml-2 text-muted">{coin.name}</span>
                  <span className="mt-1 block text-xs text-muted">{coin.id}</span>
                </button>
                <Link className="btn btn-primary" href={`/trades/new?coin=${encodeURIComponent(coin.id)}&asset=${encodeURIComponent(coin.symbol.toUpperCase())}`}>
                  {copy.market.useTrade}
                </Link>
              </li>
            ))}
          </ul>
        )
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="text-muted">
                <tr>
                  <th className="px-2 py-2 font-medium">{copy.trade.asset}</th>
                  <th className="px-2 py-2 font-medium">{copy.market.price}</th>
                  <th className="px-2 py-2 font-medium">{copy.market.change24}</th>
                  <th className="px-2 py-2 font-medium">{copy.market.change7}</th>
                  <th className="px-2 py-2 font-medium">{copy.market.cap}</th>
                  <th className="px-2 py-2 font-medium">{copy.market.vol}</th>
                  <th className="px-2 py-2 font-medium">7d</th>
                </tr>
              </thead>
              <tbody>
                {coins.map((coin) => (
                  <tr key={coin.id} className="border-t border-line">
                    <td className="px-2 py-3">
                      <div className="flex items-center gap-2">
                        {coin.image ? (
                          // Coin icons are served by CoinGecko's image host, allowed in CSP.
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={coin.image} alt="" width={22} height={22} className="h-5 w-5 rounded-full" />
                        ) : null}
                        <div>
                          <div className="font-medium uppercase">{coin.symbol}</div>
                          <div className="text-xs text-muted">{coin.name}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-2 py-3">${formatPrice(coin.price)}</td>
                    <td className={`px-2 py-3 ${pnlClass(coin.change24h)}`}>{coin.change24h == null ? "—" : formatSignedPct(coin.change24h)}</td>
                    <td className={`px-2 py-3 ${pnlClass(coin.change7d)}`}>{coin.change7d == null ? "—" : formatSignedPct(coin.change7d)}</td>
                    <td className="px-2 py-3">{coin.marketCap == null ? "—" : formatCompactUsd(coin.marketCap)}</td>
                    <td className="px-2 py-3">{coin.volume == null ? "—" : formatCompactUsd(coin.volume)}</td>
                    <td className="px-2 py-3">
                      <Sparkline values={coin.sparkline} positive={(coin.change7d ?? 0) >= 0} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn btn-ghost" disabled={page <= 1 || loading} onClick={() => void loadPage(Math.max(1, page - 1), "replace")}>
              {copy.market.prev}
            </button>
            <span className="text-sm text-muted">
              {copy.market.page} {page}
            </span>
            <button type="button" className="btn btn-ghost" disabled={!hasMore || loading} onClick={() => void loadPage(page + 1, "replace")}>
              {copy.market.next}
            </button>
            <form
              className="flex items-center gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                const next = Number(jump);
                if (Number.isInteger(next) && next >= 1 && next <= 500) void loadPage(next, "replace");
              }}
            >
              <input className="w-20 rounded-full border border-line bg-panel px-3 py-2" inputMode="numeric" value={jump} onChange={(event) => setJump(event.target.value)} aria-label={copy.market.page} />
              <button className="btn btn-ghost" type="submit">
                {copy.market.go}
              </button>
            </form>
            {loading ? <span className="text-sm text-muted">{copy.market.loading}</span> : null}
          </div>
        </>
      )}
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <article className="card">
      <p className="text-sm text-muted">{label}</p>
      <p className="stat-value mt-2 text-2xl">{value}</p>
      {hint ? <p className={`mt-1 text-sm ${pnlClassSafe(hint)}`}>{hint}</p> : null}
    </article>
  );
}

function pnlClassSafe(hint: string): string {
  if (hint.startsWith("-")) return "text-danger";
  if (hint.startsWith("+")) return "text-ok";
  return "text-muted";
}

function CoinCard({ coin, action }: { coin: MarketCoin; action: string }) {
  return (
    <article className="card flex flex-wrap items-center justify-between gap-4">
      <div>
        <h2 className="font-display text-2xl uppercase">{coin.symbol}</h2>
        <p className="text-muted">{coin.name}</p>
        <p className="stat-value mt-2">${formatPrice(coin.price)}</p>
        <p className="mt-1 text-sm text-muted">
          <span className={pnlClass(coin.change24h)}>{coin.change24h == null ? "—" : formatSignedPct(coin.change24h)}</span>
          {" · "}
          <span className={pnlClass(coin.change7d)}>{coin.change7d == null ? "—" : formatSignedPct(coin.change7d)}</span>
        </p>
      </div>
      <Sparkline values={coin.sparkline} positive={(coin.change7d ?? 0) >= 0} />
      <Link className="btn btn-primary" href={`/trades/new?coin=${encodeURIComponent(coin.id)}&asset=${encodeURIComponent(coin.symbol.toUpperCase())}`}>
        {action}
      </Link>
    </article>
  );
}
