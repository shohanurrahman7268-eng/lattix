"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { PriceChart, type ChartPoint } from "@/components/price-chart";
import { formatPrice, formatSignedPct, pnlClass } from "@/lib/format";
import { useI18n, useTitle } from "@/lib/i18n";
import type { MarketCoin, MarketPayload } from "@/lib/market/types";

const RANGES = [
  { days: 1, label: "24h" },
  { days: 7, label: "7d" },
  { days: 30, label: "30d" },
  { days: 90, label: "90d" },
  { days: 365, label: "1y" },
] as const;

export default function CoinChartPage() {
  const params = useParams<{ id: string }>();
  const id = decodeURIComponent(params.id);
  const { copy } = useI18n();
  const [days, setDays] = useState<(typeof RANGES)[number]["days"]>(7);
  const [coin, setCoin] = useState<MarketCoin | null>(null);
  const [points, setPoints] = useState<ChartPoint[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useTitle(coin ? `${coin.symbol.toUpperCase()} chart` : copy.market.chart);

  useEffect(() => {
    let cancel = false;
    void fetch(`/api/market/coin?id=${encodeURIComponent(id)}`)
      .then((response) => response.json() as Promise<MarketPayload<{ coin: MarketCoin | null }>>)
      .then((body) => {
        if (!cancel) setCoin(body.data?.coin ?? null);
      })
      .catch(() => undefined);
    return () => {
      cancel = true;
    };
  }, [id]);

  useEffect(() => {
    let cancel = false;
    setLoading(true);
    setError("");
    void fetch(`/api/market/chart?id=${encodeURIComponent(id)}&days=${days}`)
      .then((response) => response.json() as Promise<MarketPayload<{ prices: ChartPoint[] }>>)
      .then((body) => {
        if (cancel) return;
        if (!body.available || !body.data) {
          setPoints([]);
          setError(body.reason === "missing_key" ? copy.market.missing : copy.market.chartError);
          return;
        }
        setPoints(body.data.prices);
        if (body.data.prices.length < 2) setError(copy.market.chartEmpty);
      })
      .catch(() => {
        if (!cancel) setError(copy.market.chartError);
      })
      .finally(() => {
        if (!cancel) setLoading(false);
      });
    return () => {
      cancel = true;
    };
  }, [copy.market.chartEmpty, copy.market.chartError, copy.market.missing, days, id]);

  const symbol = coin?.symbol?.toUpperCase() || id;
  return (
    <div className="space-y-5">
      <Link href="/market" className="text-base text-muted">
        ← {copy.market.back}
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-center gap-3">
          {coin?.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={coin.image} alt="" width={40} height={40} className="h-10 w-10 rounded-full" />
          ) : null}
          <div>
            <h1 className="text-4xl font-bold uppercase">{symbol}</h1>
            <p className="text-lg text-muted">{coin?.name ?? id}</p>
          </div>
        </div>
        {coin ? (
          <div className="text-right">
            <p className="stat-value text-4xl">${formatPrice(coin.price)}</p>
            <p className={`text-lg font-semibold ${pnlClass(coin.change24h)}`}>
              {coin.change24h == null ? "—" : formatSignedPct(coin.change24h)} 24h
            </p>
          </div>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2" role="tablist" aria-label={copy.market.chart}>
        {RANGES.map((range) => (
          <button
            key={range.days}
            type="button"
            role="tab"
            aria-selected={days === range.days}
            className={`btn ${days === range.days ? "btn-primary" : "btn-ghost"}`}
            onClick={() => setDays(range.days)}
          >
            {range.label}
          </button>
        ))}
      </div>
      <section className="card">
        {loading ? <p className="text-muted">{copy.market.loading}</p> : null}
        {error ? <p className="alert">{error}</p> : null}
        {!loading && points && points.length > 1 ? <PriceChart points={points} /> : null}
      </section>
      <div className="flex flex-wrap gap-2">
        <Link className="btn btn-primary" href={`/trade?buy=${encodeURIComponent(symbol)}`}>
          {copy.nav.trade}
        </Link>
        <Link
          className="btn btn-ghost"
          href={`/trades/new?coin=${encodeURIComponent(id)}&asset=${encodeURIComponent(symbol)}`}
        >
          {copy.market.useTrade}
        </Link>
      </div>
    </div>
  );
}
