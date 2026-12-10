"use client";

import { useEffect, useState } from "react";
import type { MarketPayload } from "@/lib/market/types";

export function useCoinPrices(ids: string[]): { prices: Record<string, number>; available: boolean } {
  const key = [...new Set(ids.filter(Boolean))].sort().join(",");
  const [prices, setPrices] = useState<Record<string, number>>({});
  const [available, setAvailable] = useState(true);

  useEffect(() => {
    if (!key) return;
    let cancel = false;
    const load = () => {
      void fetch(`/api/market/prices?ids=${encodeURIComponent(key)}`)
        .then((response) => response.json() as Promise<MarketPayload<{ prices: Record<string, number> }>>)
        .then((body) => {
          if (cancel) return;
          setAvailable(body.available);
          setPrices(body.data?.prices ?? {});
        })
        .catch(() => {
          if (!cancel) setAvailable(false);
        });
    };
    load();
    const timer = window.setInterval(load, 60_000);
    return () => {
      cancel = true;
      window.clearInterval(timer);
    };
  }, [key]);

  return { prices, available };
}
