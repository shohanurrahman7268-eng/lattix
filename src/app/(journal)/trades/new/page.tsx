"use client";

import Link from "next/link";
import { TradeForm } from "@/components/trade-form";
import { useI18n, useTitle } from "@/lib/i18n";

export default function NewTradePage() {
  const { copy } = useI18n();
  useTitle(copy.trade.new);
  return (
    <div>
      <Link href="/trades" className="text-sm text-muted">
        ← {copy.trade.back}
      </Link>
      <h1 className="font-display mt-3 mb-5 text-4xl">{copy.trade.new}</h1>
      <TradeForm />
    </div>
  );
}
