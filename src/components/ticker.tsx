"use client";

import { useEffect, useState } from "react";
import { TokenMark } from "@/components/dark-menu";
import { formatPrice, formatSignedPct, pnlClass } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { MarketPayload, TickerCoin } from "@/lib/market/types";

export function PriceTicker() {
  const { copy } = useI18n();
  const [coins, setCoins] = useState<TickerCoin[]>([]);
  const [reason, setReason] = useState<string | null>("loading");

  useEffect(() => {
    let cancel = false;
    const load = () => {
      void fetch("/api/market/ticker")
        .then((response) => response.json() as Promise<MarketPayload<{ coins: TickerCoin[] }>>)
        .then((body) => {
          if (cancel) return;
          setCoins(body.data?.coins ?? []);
          setReason(body.available ? null : body.reason ?? "upstream");
        })
        .catch(() => {
          if (!cancel) setReason("upstream");
        });
    };
    load();
    const timer = window.setInterval(load, 60_000);
    return () => {
      cancel = true;
      window.clearInterval(timer);
    };
  }, []);

  if (reason === "loading") {
    return <div className="ticker-bar px-4 py-3 text-base text-muted">{copy.market.loading}</div>;
  }
  if (reason || coins.length === 0) {
    return (
      <div className="ticker-bar px-4 py-3 text-base text-muted">
        {reason === "missing_key" ? copy.market.missing : copy.market.unavailable}
      </div>
    );
  }

  const loop = [...coins, ...coins];
  return (
    <div className="ticker-bar max-w-full overflow-hidden">
      <div className="ticker-track flex w-max gap-8 py-2.5 pr-8">
        {loop.map((coin, index) => (
          <span key={`${coin.id}-${index}`} className="ticker-item">
            <TokenMark symbol={coin.symbol} image={coin.image} className="ticker-logo" />
            <span className="font-semibold uppercase tracking-wide">{coin.symbol}</span>
            <span className="num text-text">${formatPrice(coin.price)}</span>
            <span className={`num font-semibold ${pnlClass(coin.change24h)}`}>{coin.change24h == null ? "—" : formatSignedPct(coin.change24h)}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
