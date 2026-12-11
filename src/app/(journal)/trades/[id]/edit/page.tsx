"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { TradeForm } from "@/components/trade-form";
import { useJournal } from "@/lib/client/journal";
import { useI18n, useTitle } from "@/lib/i18n";

export default function EditTradePage() {
  const params = useParams<{ id: string }>();
  const { copy } = useI18n();
  const { trades } = useJournal();
  const trade = trades.find((item) => item.id === params.id);
  useTitle(copy.trade.edit);
  if (!trade) return <p className="text-muted">{copy.common.loading}</p>;
  return (
    <div>
      <Link href={`/trades/${trade.id}`} className="text-base text-muted">
        ← {trade.asset}
      </Link>
      <h1 className="font-display mt-3 mb-5 text-4xl">{copy.trade.edit}</h1>
      <TradeForm initial={trade} />
    </div>
  );
}
