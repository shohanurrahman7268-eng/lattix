"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/client/api";
import { decryptTrade, encryptTrade } from "@/lib/crypto/trades";
import { tradeSchema, type Trade } from "@/lib/trades/types";
import { useSession } from "@/lib/client/session";

interface JournalValue {
  trades: Trade[];
  loading: boolean;
  error: string;
  failed: number;
  reload: () => Promise<void>;
  save: (trade: Trade) => Promise<void>;
  remove: (id: string) => Promise<void>;
  importTrades: (trades: Trade[]) => Promise<number>;
}

const JournalContext = createContext<JournalValue | null>(null);

export function JournalProvider({ children }: { children: React.ReactNode }) {
  const { status, dek } = useSession();
  const [trades, setTrades] = useState<Trade[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [failed, setFailed] = useState(0);

  const reload = useCallback(async () => {
    if (!dek) return;
    setLoading(true);
    setError("");
    try {
      const data = await api<{ trades: { id: string; ciphertext: string }[] }>("/api/trades");
      const opened: Trade[] = [];
      let bad = 0;
      for (const row of data.trades) {
        try {
          opened.push(decryptTrade(dek, row.id, row.ciphertext));
        } catch {
          bad += 1;
        }
      }
      setTrades(opened);
      setFailed(bad);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load trades.");
    } finally {
      setLoading(false);
    }
  }, [dek]);

  useEffect(() => {
    if (status === "unlocked") void reload();
    if (status !== "unlocked") {
      setTrades([]);
      setFailed(0);
    }
  }, [status, reload]);

  const save = useCallback(
    async (trade: Trade) => {
      if (!dek) throw new Error("Unlock the vault first.");
      const parsed = tradeSchema.parse(trade);
      const ciphertext = encryptTrade(dek, parsed);
      const exists = trades.some((item) => item.id === parsed.id);
      if (exists) {
        await api(`/api/trades/${parsed.id}`, { method: "PUT", body: { id: parsed.id, ciphertext } });
      } else {
        await api("/api/trades", { body: { id: parsed.id, ciphertext } });
      }
      await reload();
    },
    [dek, reload, trades],
  );

  const remove = useCallback(
    async (id: string) => {
      await api(`/api/trades/${id}`, { method: "DELETE" });
      await reload();
    },
    [reload],
  );

  const importTrades = useCallback(
    async (incoming: Trade[]) => {
      if (!dek) throw new Error("Unlock the vault first.");
      const payload = incoming.map((trade) => {
        const parsed = tradeSchema.parse(trade);
        return { id: parsed.id, ciphertext: encryptTrade(dek, parsed) };
      });
      let inserted = 0;
      for (let i = 0; i < payload.length; i += 100) {
        const chunk = payload.slice(i, i + 100);
        const result = await api<{ inserted: number }>("/api/trades/batch", { body: { trades: chunk } });
        inserted += result.inserted;
      }
      await reload();
      return inserted;
    },
    [dek, reload],
  );

  const value = useMemo(
    () => ({ trades, loading, error, failed, reload, save, remove, importTrades }),
    [trades, loading, error, failed, reload, save, remove, importTrades],
  );

  return <JournalContext.Provider value={value}>{children}</JournalContext.Provider>;
}

export function useJournal(): JournalValue {
  const value = useContext(JournalContext);
  if (!value) throw new Error("useJournal outside provider");
  return value;
}
