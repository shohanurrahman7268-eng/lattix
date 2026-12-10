"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/lib/i18n";
import { useJournal } from "@/lib/client/journal";
import { formatR, formatSignedMoney, formatSignedPct, fromLocalInput, pnlClass, toLocalInput } from "@/lib/format";
import { tradeMath } from "@/lib/trades/pnl";
import { tradeSchema, type Trade } from "@/lib/trades/types";

const EMOTIONS = ["", "calm", "confident", "fearful", "fomo", "revenge", "greedy", "bored", "tilted"] as const;
const MISTAKES = ["", "early entry", "late entry", "no stop", "moved stop", "oversized", "revenge trade", "ignored plan", "early exit"] as const;

async function compressImage(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1280 / bitmap.width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not read that image.");
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.72));
  if (!blob) throw new Error("Could not compress that image.");
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read that image."));
    reader.readAsDataURL(blob);
  });
  if (dataUrl.length > 1_400_000) throw new Error("Screenshot is still too large.");
  return dataUrl;
}

function num(value: string): number | null {
  if (!value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

export function TradeForm({ initial }: { initial?: Trade }) {
  const { copy } = useI18n();
  const { save } = useJournal();
  const router = useRouter();
  const [asset, setAsset] = useState(initial?.asset ?? "");
  const [assetClass, setAssetClass] = useState<Trade["assetClass"]>(initial?.assetClass ?? "crypto");
  const [market, setMarket] = useState<Trade["market"]>(initial?.market ?? "futures");
  const [side, setSide] = useState<Trade["side"]>(initial?.side ?? "long");
  const [entry, setEntry] = useState(initial ? String(initial.entry) : "");
  const [exit, setExit] = useState(initial?.exit != null ? String(initial.exit) : "");
  const [size, setSize] = useState(initial ? String(initial.size) : "");
  const [leverage, setLeverage] = useState(initial ? String(initial.leverage) : "1");
  const [fees, setFees] = useState(initial ? String(initial.fees) : "0");
  const [stop, setStop] = useState(initial?.stopLoss != null ? String(initial.stopLoss) : "");
  const [take, setTake] = useState(initial?.takeProfit != null ? String(initial.takeProfit) : "");
  const [opened, setOpened] = useState(toLocalInput(initial?.openedAt ?? new Date().toISOString()));
  const [closedAt, setClosedAt] = useState(toLocalInput(initial?.closedAt ?? null));
  const [closed, setClosed] = useState(Boolean(initial?.exit != null && initial.closedAt));
  const [strategy, setStrategy] = useState(initial?.strategy ?? "");
  const [emotion, setEmotion] = useState(initial?.emotion ?? "");
  const [mistake, setMistake] = useState(initial?.mistake ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [screenshot, setScreenshot] = useState<string | null>(initial?.screenshot ?? null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const preview = useMemo(() => {
    const entryN = num(entry);
    const sizeN = num(size);
    if (entryN == null || sizeN == null || !Number.isFinite(entryN) || !Number.isFinite(sizeN) || entryN <= 0 || sizeN <= 0) return null;
    const exitN = num(exit);
    const stopN = num(stop);
    return tradeMath({
      side,
      entry: entryN,
      exit: closed && exitN != null && Number.isFinite(exitN) ? exitN : null,
      size: sizeN,
      leverage: num(leverage) && Number(leverage) >= 1 ? Number(leverage) : 1,
      fees: num(fees) && Number(fees) >= 0 ? Number(fees) : 0,
      stopLoss: stopN != null && Number.isFinite(stopN) ? stopN : null,
      closedAt: closed ? fromLocalInput(closedAt) ?? fromLocalInput(opened) : null,
    });
  }, [closed, closedAt, entry, exit, fees, leverage, opened, side, size, stop]);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    const entryN = num(entry);
    const sizeN = num(size);
    const exitN = num(exit);
    const openedAt = fromLocalInput(opened);
    const closeTime = closed ? fromLocalInput(closedAt) ?? openedAt : null;
    const draft = {
      id: initial?.id ?? crypto.randomUUID(),
      asset,
      assetClass,
      market,
      side,
      entry: entryN ?? Number.NaN,
      exit: closed ? exitN : null,
      size: sizeN ?? Number.NaN,
      leverage: num(leverage) ?? 1,
      fees: num(fees) ?? 0,
      stopLoss: num(stop),
      takeProfit: num(take),
      openedAt: openedAt ?? "",
      closedAt: closed ? closeTime : null,
      strategy,
      emotion,
      mistake,
      notes,
      screenshot,
    };
    const parsed = tradeSchema.safeParse(draft);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? copy.common.error);
      return;
    }
    setBusy(true);
    try {
      await save(parsed.data);
      router.push(`/trades/${parsed.data.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : copy.common.error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4 lg:grid-cols-[1.4fr_0.8fr]">
      <div className="card grid gap-4 sm:grid-cols-2">
        <div className="field sm:col-span-2">
          <label htmlFor="asset">{copy.trade.asset}</label>
          <input id="asset" list="pairs" value={asset} onChange={(event) => setAsset(event.target.value)} required />
          <datalist id="pairs">
            {["BTC/USDT", "ETH/USDT", "SOL/USDT", "EUR/USD", "GBP/USD", "AAPL", "NVDA"].map((pair) => (
              <option key={pair} value={pair} />
            ))}
          </datalist>
        </div>
        <Select label={copy.trade.assetClass} value={assetClass} onChange={setAssetClass} options={[["crypto", copy.trade.crypto], ["stock", copy.trade.stock], ["forex", copy.trade.forex]]} />
        <Select label={copy.trade.market} value={market} onChange={setMarket} options={[["spot", copy.trade.spot], ["futures", copy.trade.futures]]} />
        <Select label={copy.trade.side} value={side} onChange={setSide} options={[["long", copy.trade.long], ["short", copy.trade.short]]} />
        <NumberField id="entry" label={copy.trade.entry} value={entry} onChange={setEntry} />
        <NumberField id="size" label={copy.trade.size} value={size} onChange={setSize} />
        <NumberField id="leverage" label={copy.trade.leverage} value={leverage} onChange={setLeverage} />
        <NumberField id="fees" label={copy.trade.fees} value={fees} onChange={setFees} />
        <NumberField id="stop" label={copy.trade.stop} value={stop} onChange={setStop} />
        <NumberField id="take" label={copy.trade.take} value={take} onChange={setTake} />
        <div className="field">
          <label htmlFor="opened">{copy.trade.opened}</label>
          <input id="opened" type="datetime-local" value={opened} onChange={(event) => setOpened(event.target.value)} required />
        </div>
        <div className="field">
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" checked={closed} onChange={(event) => setClosed(event.target.checked)} />
            {copy.trade.closedToggle}
          </label>
          {closed ? (
            <>
              <label htmlFor="exit">{copy.trade.exit}</label>
              <input id="exit" inputMode="decimal" value={exit} onChange={(event) => setExit(event.target.value)} />
              <label htmlFor="closedAt">{copy.trade.closedAt}</label>
              <input id="closedAt" type="datetime-local" value={closedAt} onChange={(event) => setClosedAt(event.target.value)} />
            </>
          ) : null}
        </div>
        <div className="field">
          <label htmlFor="strategy">{copy.trade.strategy}</label>
          <input id="strategy" list="strategies" value={strategy} onChange={(event) => setStrategy(event.target.value)} />
          <datalist id="strategies">
            {["breakout", "mean reversion", "trend", "scalp", "swing"].map((item) => (
              <option key={item} value={item} />
            ))}
          </datalist>
        </div>
        <Select
          label={copy.trade.emotion}
          value={emotion}
          onChange={setEmotion}
          options={EMOTIONS.map((item) => [item, copy.emotions[item]])}
        />
        <Select
          label={copy.trade.mistake}
          value={mistake}
          onChange={setMistake}
          options={MISTAKES.map((item) => [item, copy.mistakes[item]])}
        />
        <div className="field sm:col-span-2">
          <label htmlFor="notes">{copy.trade.notes}</label>
          <textarea id="notes" value={notes} onChange={(event) => setNotes(event.target.value)} />
        </div>
        <div className="field sm:col-span-2">
          <label htmlFor="shot">{copy.trade.shot}</label>
          <input
            id="shot"
            type="file"
            accept="image/*"
            onChange={async (event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              try {
                setScreenshot(await compressImage(file));
              } catch (err) {
                setError(err instanceof Error ? err.message : copy.common.error);
              }
            }}
          />
          <p className="text-sm text-muted">{copy.trade.shotHint}</p>
          {screenshot ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={screenshot} alt="" className="mt-2 max-h-48 rounded-xl border border-line" />
              <button type="button" className="btn btn-ghost mt-2" onClick={() => setScreenshot(null)}>
                {copy.trade.remove}
              </button>
            </>
          ) : null}
        </div>
        {error ? <p className="alert sm:col-span-2">{error}</p> : null}
        <div className="sm:col-span-2">
          <button className="btn btn-primary" disabled={busy} type="submit">
            {busy ? copy.auth.working : copy.trade.save}
          </button>
        </div>
      </div>
      <aside className="card h-fit">
        <p className="text-sm text-muted">{copy.trade.preview}</p>
        {preview?.status === "closed" && preview.pnl != null ? (
          <>
            <p className={`stat-value mt-2 ${pnlClass(preview.pnl)}`}>{formatSignedMoney(preview.pnl)}</p>
            <p className="mt-2 text-muted">
              {preview.pnlPct != null ? formatSignedPct(preview.pnlPct) : "—"} · {formatR(preview.rMultiple)}
            </p>
          </>
        ) : (
          <p className="mt-3 text-muted">{copy.dashboard.open}</p>
        )}
        <p className="mt-4 text-sm leading-6 text-muted">{copy.dashboard.formula}</p>
      </aside>
    </form>
  );
}

function NumberField({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (value: string) => void }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} inputMode="decimal" value={value} onChange={(event) => onChange(event.target.value)} />
    </div>
  );
}

function Select<T extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: [T, string][];
}) {
  return (
    <div className="field">
      <label>{label}</label>
      <select value={value} onChange={(event) => onChange(event.target.value as T)}>
        {options.map(([option, text]) => (
          <option key={option || "none"} value={option}>
            {text}
          </option>
        ))}
      </select>
    </div>
  );
}
