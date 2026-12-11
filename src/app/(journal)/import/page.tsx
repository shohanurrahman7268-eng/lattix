"use client";

import { useState } from "react";
import { useJournal } from "@/lib/client/journal";
import { downloadFile } from "@/lib/client/api";
import { useSession } from "@/lib/client/session";
import { signCsvExport } from "@/lib/crypto/sign-export";
import { useI18n, useTitle } from "@/lib/i18n";
import { csvToTrades, tradesToCsv, type CsvImportResult } from "@/lib/trades/csv";
import type { Trade } from "@/lib/trades/types";

export default function ImportPage() {
  const { copy } = useI18n();
  const { trades, importTrades } = useJournal();
  const { dsaSecretKey, dsaPublicKey } = useSession();
  useTitle(copy.csv.title);
  const [parsed, setParsed] = useState<CsvImportResult | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="font-display text-4xl">{copy.csv.title}</h1>
      <p className="mt-3 leading-7 text-muted">{copy.csv.body}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className="btn btn-ghost" onClick={() => downloadFile("lattix-trades.csv", tradesToCsv(trades), "text/csv")}>
          {copy.csv.export}
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => {
            if (!dsaSecretKey || !dsaPublicKey) return;
            const csv = tradesToCsv(trades).replace(/^\uFEFF/, "");
            const signed = signCsvExport(csv, dsaSecretKey, dsaPublicKey);
            downloadFile("lattix-trades.lattix.json", JSON.stringify(signed, null, 2), "application/json");
          }}
        >
          {copy.csv.signed}
        </button>
      </div>
      <form
        className="card mt-6 grid gap-4"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!parsed) return;
          setBusy(true);
          setError("");
          try {
            const rows: Trade[] = parsed.trades.map((trade) => ({ ...trade, id: crypto.randomUUID(), screenshot: null }));
            const inserted = await importTrades(rows);
            setMessage(String(inserted));
            setParsed(null);
          } catch (err) {
            setError(err instanceof Error ? err.message : copy.common.error);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="field">
          <label htmlFor="csv">{copy.csv.choose}</label>
          <input
            id="csv"
            type="file"
            accept=".csv,text/csv"
            onChange={async (event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              setParsed(csvToTrades(await file.text()));
              setMessage("");
            }}
          />
        </div>
        {parsed ? (
          <p className="text-base text-muted">
            {parsed.trades.length} {copy.csv.ready}. {copy.csv.errors}: {parsed.errors.length}
          </p>
        ) : null}
        {parsed?.errors.slice(0, 8).map((row) => (
          <p key={`${row.line}-${row.message}`} className="text-base text-danger">
            {row.line}: {row.message}
          </p>
        ))}
        {error ? <p className="alert">{error}</p> : null}
        {message ? <p className="ok-banner">{message}</p> : null}
        <button className="btn btn-primary" type="submit" disabled={busy || !parsed || parsed.trades.length === 0}>
          {busy ? copy.auth.working : copy.csv.import}
        </button>
      </form>
    </div>
  );
}
