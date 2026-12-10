import { tradeImportSchema, type Trade } from "@/lib/trades/types";

export const CSV_COLUMNS = [
  "asset",
  "asset_class",
  "market",
  "side",
  "entry",
  "exit",
  "size",
  "leverage",
  "fees",
  "stop_loss",
  "take_profit",
  "opened_at",
  "closed_at",
  "strategy",
  "emotion",
  "mistake",
  "notes",
] as const;

function escapeCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  const text = String(value);
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function tradesToCsv(trades: Trade[]): string {
  const lines = [CSV_COLUMNS.join(",")];
  for (const trade of trades) {
    lines.push(
      [
        trade.asset,
        trade.assetClass,
        trade.market,
        trade.side,
        trade.entry,
        trade.exit,
        trade.size,
        trade.leverage,
        trade.fees,
        trade.stopLoss,
        trade.takeProfit,
        trade.openedAt,
        trade.closedAt,
        trade.strategy,
        trade.emotion,
        trade.mistake,
        trade.notes,
      ]
        .map(escapeCell)
        .join(","),
    );
  }
  return `\uFEFF${lines.join("\n")}\n`;
}

export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < src.length; i += 1) {
    const char = src[i]!;
    if (quoted) {
      if (char === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
      continue;
    }
    if (char === ",") {
      row.push(field);
      field = "";
      continue;
    }
    if (char === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      continue;
    }
    field += char;
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((cells) => cells.some((cell) => cell.trim() !== ""));
}

const HEADER_ALIASES: Record<string, string> = {
  asset: "asset",
  pair: "asset",
  symbol: "asset",
  ticker: "asset",
  asset_class: "asset_class",
  assetclass: "asset_class",
  class: "asset_class",
  market: "market",
  side: "side",
  direction: "side",
  entry: "entry",
  entry_price: "entry",
  exit: "exit",
  exit_price: "exit",
  size: "size",
  qty: "size",
  quantity: "size",
  leverage: "leverage",
  lev: "leverage",
  fees: "fees",
  fee: "fees",
  stop_loss: "stop_loss",
  stoploss: "stop_loss",
  sl: "stop_loss",
  take_profit: "take_profit",
  takeprofit: "take_profit",
  tp: "take_profit",
  opened_at: "opened_at",
  open_time: "opened_at",
  opened: "opened_at",
  closed_at: "closed_at",
  close_time: "closed_at",
  closed: "closed_at",
  strategy: "strategy",
  setup: "strategy",
  emotion: "emotion",
  mistake: "mistake",
  notes: "notes",
  note: "notes",
};

export interface CsvImportResult {
  trades: Omit<Trade, "id" | "screenshot">[];
  errors: { line: number; message: string }[];
}

function headerKey(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, "_");
}

function parseNumber(value: string | undefined): number | null {
  if (value == null) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed.replace(/[$,]/g, ""));
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

function parseTime(value: string | undefined): string | null {
  if (!value || !value.trim()) return null;
  const trimmed = value.trim().replace(" ", "T");
  const date = new Date(trimmed);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

function normalizeSide(value: string): "long" | "short" | null {
  const side = value.trim().toLowerCase();
  if (side === "long" || side === "buy") return "long";
  if (side === "short" || side === "sell") return "short";
  return null;
}

export function csvToTrades(text: string): CsvImportResult {
  const rows = parseCsv(text);
  if (rows.length === 0) return { trades: [], errors: [{ line: 1, message: "The file is empty." }] };
  const header = rows[0]!.map(headerKey);
  const index = new Map<string, number>();
  header.forEach((cell, cellIndex) => {
    const canonical = HEADER_ALIASES[cell];
    if (canonical && !index.has(canonical)) index.set(canonical, cellIndex);
  });
  if (!index.has("asset") || !index.has("entry") || !index.has("size")) {
    return {
      trades: [],
      errors: [{ line: 1, message: "The header must include asset, entry, and size columns." }],
    };
  }

  const trades: CsvImportResult["trades"] = [];
  const errors: CsvImportResult["errors"] = [];
  const cell = (row: string[], key: string) => {
    const at = index.get(key);
    return at == null ? "" : (row[at] ?? "");
  };

  rows.slice(1).forEach((row, offset) => {
    const line = offset + 2;
    const side = normalizeSide(cell(row, "side") || "long");
    const assetClassRaw = (cell(row, "asset_class") || "crypto").trim().toLowerCase();
    const marketRaw = (cell(row, "market") || "spot").trim().toLowerCase();
    const entry = parseNumber(cell(row, "entry"));
    const exit = parseNumber(cell(row, "exit"));
    const size = parseNumber(cell(row, "size"));
    const leverage = parseNumber(cell(row, "leverage"));
    const fees = parseNumber(cell(row, "fees"));
    const stopLoss = parseNumber(cell(row, "stop_loss"));
    const takeProfit = parseNumber(cell(row, "take_profit"));
    const openedAt = parseTime(cell(row, "opened_at")) ?? new Date().toISOString();
    const closedAt = parseTime(cell(row, "closed_at"));
    if (!side) {
      errors.push({ line, message: "Side must be long, short, buy, or sell." });
      return;
    }
    if (entry == null || Number.isNaN(entry) || size == null || Number.isNaN(size)) {
      errors.push({ line, message: "Entry and size must be numbers." });
      return;
    }
    if (exit != null && Number.isNaN(exit)) {
      errors.push({ line, message: "Exit is not a number." });
      return;
    }
    const draft = {
      asset: cell(row, "asset").trim(),
      assetClass: assetClassRaw,
      market: marketRaw,
      side,
      entry,
      exit: exit == null ? (closedAt ? null : null) : exit,
      size,
      leverage: leverage == null || Number.isNaN(leverage) ? 1 : leverage,
      fees: fees == null || Number.isNaN(fees) ? 0 : fees,
      stopLoss: stopLoss == null || Number.isNaN(stopLoss) ? null : stopLoss,
      takeProfit: takeProfit == null || Number.isNaN(takeProfit) ? null : takeProfit,
      openedAt,
      closedAt: exit == null ? null : closedAt,
      strategy: cell(row, "strategy").trim(),
      emotion: cell(row, "emotion").trim(),
      mistake: cell(row, "mistake").trim(),
      notes: cell(row, "notes").trim(),
    };
    if (draft.exit != null && !draft.closedAt) draft.closedAt = draft.openedAt;
    if (draft.exit == null) draft.closedAt = null;
    const parsed = tradeImportSchema.safeParse(draft);
    if (!parsed.success) {
      errors.push({ line, message: parsed.error.issues[0]?.message ?? "Invalid row." });
      return;
    }
    trades.push(parsed.data);
  });

  return { trades, errors };
}
