"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { TradeForm } from "@/components/trade-form";
import { useI18n, useTitle } from "@/lib/i18n";
import type { Trade } from "@/lib/trades/types";

export default function NewTradePage() {
  return (
    <Suspense fallback={null}>
      <NewTradeForm />
    </Suspense>
  );
}

function NewTradeForm() {
  const { copy } = useI18n();
  const params = useSearchParams();
  useTitle(copy.trade.new);
  const coin = params.get("coin");
  const asset = params.get("asset");
  const preset: Partial<Trade> | undefined =
    coin || asset
      ? {
          asset: asset ? `${asset}/USDT` : "",
          assetClass: "crypto",
          coinId: coin,
          market: "spot",
          side: "long",
        }
      : undefined;
  return (
    <div>
      <Link href="/trades" className="text-sm text-muted">
        ← {copy.trade.back}
      </Link>
      <h1 className="font-display mt-3 mb-5 text-4xl">{copy.trade.new}</h1>
      <TradeForm initial={preset} />
    </div>
  );
}
