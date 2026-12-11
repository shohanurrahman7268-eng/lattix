"use client";

import { useEffect, useState } from "react";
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
    return <div className="border-b border-line px-4 py-3 text-base text-muted">{copy.market.loading}</div>;
  }
  if (reason || coins.length === 0) {
    return (
      <div className="border-b border-line px-4 py-3 text-base text-muted">
        {reason === "missing_key" ? copy.market.missing : copy.market.unavailable}
      </div>
    );
  }

  const loop = [...coins, ...coins];
  return (
    <div className="max-w-full overflow-hidden border-b border-line bg-panel/70">
      <div className="ticker-track flex w-max gap-8 py-3 pr-8">
        {loop.map((coin, index) => (
          <span key={`${coin.id}-${index}`} className="flex items-baseline gap-2 text-base">
            <span className="font-medium uppercase">{coin.symbol}</span>
            <span>${formatPrice(coin.price)}</span>
            <span className={pnlClass(coin.change24h)}>{coin.change24h == null ? "—" : formatSignedPct(coin.change24h)}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
