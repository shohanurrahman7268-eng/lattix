"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Sparkline } from "@/components/sparkline";
import { formatCompactUsd, formatPrice, formatSignedPct, pnlClass } from "@/lib/format";
import { useI18n, useTitle } from "@/lib/i18n";
import { MARKET_PAGE_SIZE, type CoinRef, type GlobalStats, type MarketCoin, type MarketPayload, type TrendingCoin } from "@/lib/market/types";

export default function MarketPage() {
  const { copy } = useI18n();
  const router = useRouter();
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
  const [jump, setJump] = useState("1");
  const [list, setList] = useState<"all" | "solana">("all");
  const [spotlight, setSpotlight] = useState<MarketCoin[]>([]);
  const requestRef = useRef(0);

  async function loadPage(nextPage: number, mode: "replace" | "append", category: "all" | "solana") {
    const request = ++requestRef.current;
    setLoading(true);
    try {
      const filter = category === "solana" ? "&category=solana-ecosystem" : "";
      const response = await fetch(`/api/market/markets?page=${nextPage}${filter}`);
      const body = (await response.json()) as MarketPayload<{ page: number; coins: MarketCoin[] }>;
      if (request !== requestRef.current) return;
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
      if (request === requestRef.current) setReason("upstream");
    } finally {
      if (request === requestRef.current) setLoading(false);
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
    void loadPage(1, "replace", "all");
  }, []);

  useEffect(() => {
    if (list !== "solana") return;
    void fetch("/api/market/solana")
      .then((response) => response.json() as Promise<MarketPayload<{ coins: MarketCoin[] }>>)
      .then((body) => setSpotlight(body.data?.coins ?? []))
      .catch(() => setSpotlight([]));
  }, [list]);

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

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-4xl font-bold">{copy.market.title}</h1>
          <p className="mt-1 text-base text-muted">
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
          <h2 className="mb-3 text-base font-semibold text-muted">{copy.market.trending}</h2>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {trending.map((coin) => (
              <Link key={coin.id} href={`/market/${encodeURIComponent(coin.id)}`} className="btn btn-ghost shrink-0">
                {coin.symbol.toUpperCase()}
                <span className={pnlClass(coin.change24h)}>{coin.change24h == null ? "" : formatSignedPct(coin.change24h)}</span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}
      <div className="mode-switch" role="group" aria-label={copy.market.solanaEcosystem}>
        <button type="button" className={`btn ${list === "all" ? "btn-primary" : "btn-ghost"}`} aria-pressed={list === "all"} onClick={() => { setList("all"); void loadPage(1, "replace", "all"); }}>
          {copy.market.allMarkets}
        </button>
        <button type="button" className={`btn ${list === "solana" ? "mode-solana" : "btn-ghost"}`} aria-pressed={list === "solana"} onClick={() => { setList("solana"); void loadPage(1, "replace", "solana"); }}>
          {copy.market.solanaEcosystem}
        </button>
      </div>
      {list === "solana" ? (
        <section className="space-y-3">
          <p className="text-base leading-7 text-muted">{copy.market.solanaHint}</p>
          {spotlight.length > 0 ? (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {spotlight.map((coin) => (
                <Link key={coin.id} href={`/market/${encodeURIComponent(coin.id)}`} className="btn btn-ghost shrink-0">
                  {coin.symbol.toUpperCase()} ${formatPrice(coin.price)}
                  <span className={pnlClass(coin.change24h)}>{coin.change24h == null ? "" : formatSignedPct(coin.change24h)}</span>
                </Link>
              ))}
              <Link href="/trade?network=solana" className="btn btn-primary shrink-0">
                {copy.nav.trade}
              </Link>
            </div>
          ) : null}
        </section>
      ) : null}
      <div className="field">
        <label htmlFor="coin-search">{copy.market.search}</label>
        <input id="coin-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="bitcoin, ETH, solana" />
      </div>
      {results ? (
        results.length === 0 ? (
          <p className="text-muted">{copy.market.noMatch}</p>
        ) : (
          <ul className="grid gap-2">
            {results.map((coin) => (
              <li key={coin.id} className="card flex flex-wrap items-center justify-between gap-3">
                <Link href={`/market/${encodeURIComponent(coin.id)}`} className="text-left no-underline">
                  <span className="font-medium uppercase">{coin.symbol}</span>
                  <span className="ml-2 text-muted">{coin.name}</span>
                  <span className="mt-1 block text-base text-muted">{coin.id}</span>
                </Link>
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
            <table className="w-full min-w-[760px] text-left text-base">
              <thead className="text-muted">
                <tr>
                  <th className="px-3 py-3 font-semibold">{copy.trade.asset}</th>
                  <th className="px-3 py-3 font-semibold">{copy.market.price}</th>
                  <th className="px-3 py-3 font-semibold">{copy.market.change24}</th>
                  <th className="px-3 py-3 font-semibold">{copy.market.change7}</th>
                  <th className="px-3 py-3 font-semibold">{copy.market.cap}</th>
                  <th className="px-3 py-3 font-semibold">{copy.market.vol}</th>
                  <th className="px-3 py-3 font-semibold">7d</th>
                </tr>
              </thead>
              <tbody>
                {coins.map((coin) => (
                  <tr
                    key={coin.id}
                    className="cursor-pointer border-t border-line"
                    onClick={() => router.push(`/market/${encodeURIComponent(coin.id)}`)}
                  >
                    <td className="px-3 py-4">
                      <Link href={`/market/${encodeURIComponent(coin.id)}`} className="flex items-center gap-3 no-underline">
                        {coin.image ? (
                          // Coin icons are served by CoinGecko's image host, allowed in CSP.
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={coin.image} alt="" width={32} height={32} className="h-8 w-8 rounded-full" />
                        ) : null}
                        <div>
                          <div className="text-lg font-bold uppercase">{coin.symbol}</div>
                          <div className="text-[15px] text-muted">{coin.name}</div>
                        </div>
                      </Link>
                    </td>
                    <td className="px-3 py-4 text-lg font-semibold">${formatPrice(coin.price)}</td>
                    <td className={`px-3 py-4 font-semibold ${pnlClass(coin.change24h)}`}>{coin.change24h == null ? "—" : formatSignedPct(coin.change24h)}</td>
                    <td className={`px-3 py-4 font-semibold ${pnlClass(coin.change7d)}`}>{coin.change7d == null ? "—" : formatSignedPct(coin.change7d)}</td>
                    <td className="px-3 py-4">{coin.marketCap == null ? "—" : formatCompactUsd(coin.marketCap)}</td>
                    <td className="px-3 py-4">{coin.volume == null ? "—" : formatCompactUsd(coin.volume)}</td>
                    <td className="px-3 py-4">
                      <Link href={`/market/${encodeURIComponent(coin.id)}`} className="inline-flex no-underline" aria-label={`${coin.name} chart`}>
                        <Sparkline values={coin.sparkline} positive={(coin.change7d ?? 0) >= 0} />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn btn-ghost" disabled={page <= 1 || loading} onClick={() => void loadPage(Math.max(1, page - 1), "replace", list)}>
              {copy.market.prev}
            </button>
            <span className="text-base text-muted">
              {copy.market.page} {page}
            </span>
            <button type="button" className="btn btn-ghost" disabled={!hasMore || loading} onClick={() => void loadPage(page + 1, "replace", list)}>
              {copy.market.next}
            </button>
            <form
              className="flex items-center gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                const next = Number(jump);
                if (Number.isInteger(next) && next >= 1 && next <= 500) void loadPage(next, "replace", list);
              }}
            >
              <input className="w-20 rounded-full border border-line bg-panel px-3 py-2" inputMode="numeric" value={jump} onChange={(event) => setJump(event.target.value)} aria-label={copy.market.page} />
              <button className="btn btn-ghost" type="submit">
                {copy.market.go}
              </button>
            </form>
            {loading ? <span className="text-base text-muted">{copy.market.loading}</span> : null}
          </div>
        </>
      )}
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <article className="card">
      <p className="text-base text-muted">{label}</p>
      <p className="stat-value mt-2">{value}</p>
      {hint ? <p className={`mt-1 text-base font-semibold ${pnlClassSafe(hint)}`}>{hint}</p> : null}
    </article>
  );
}

function pnlClassSafe(hint: string): string {
  if (hint.startsWith("-")) return "text-danger";
  if (hint.startsWith("+")) return "text-ok";
  return "text-muted";
}

