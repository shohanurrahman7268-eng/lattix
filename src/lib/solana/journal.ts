import { isSolanaSignature, solanaExplorerUrls, type SolanaCluster } from "@/lib/solana/chains";
import { fillPrice } from "@/lib/testnet/journal";
import { formatUnits } from "@/lib/swap/math";
import { tradeSchema, type Trade } from "@/lib/trades/types";

export const SOLANA_STRATEGY = "Solana";
export const SOLANA_DEVNET_STRATEGY = "Solana Devnet";

export function isSolanaTrade(trade: { strategy: string; notes: string }): boolean {
  const strategy = trade.strategy.trim().toLowerCase();
  return strategy === "solana" || strategy === "solana devnet" || /^\s*solana\b/i.test(trade.notes);
}

export function isSolanaDevnetTrade(trade: { strategy: string; notes: string }): boolean {
  const strategy = trade.strategy.trim().toLowerCase();
  return strategy === "solana devnet" || /^\s*solana devnet\b/i.test(trade.notes);
}

export function solanaJournalTrade(input: {
  id?: string;
  cluster: SolanaCluster;
  sellSymbol: string;
  buySymbol: string;
  amountIn: bigint;
  amountOut: bigint;
  sellDecimals: number;
  buyDecimals: number;
  txSignature: string;
  routeLabel: string;
  buyCoinId?: string | null;
  amountInUsd?: number | null;
  openedAt?: string;
}): Trade {
  const links = solanaExplorerUrls(input.cluster, input.txSignature);
  if (!links || !isSolanaSignature(input.txSignature)) throw new Error("A confirmed transaction signature is required.");
  const size = Number(formatUnits(input.amountOut, input.buyDecimals, 8));
  if (!Number.isFinite(size) || size <= 0) throw new Error("Amount is too small to log.");
  const asset = `${input.sellSymbol}/${input.buySymbol}`.trim().slice(0, 32);
  if (!asset || asset === "/") throw new Error("Pair is missing.");
  let entry = fillPrice(input.amountIn, input.sellDecimals, input.amountOut, input.buyDecimals);
  let coinId: string | null = null;
  if (input.amountInUsd != null && input.amountInUsd > 0) {
    const usd = input.amountInUsd / size;
    if (Number.isFinite(usd) && usd > 0 && input.buyCoinId) {
      entry = usd;
      coinId = input.buyCoinId;
    }
  }
  const tag = input.cluster === "devnet" ? "Solana Devnet" : "Solana";
  const notes = `${tag} · ${input.routeLabel} · ${links.solscan} · ${links.explorer}`;
  return tradeSchema.parse({
    id: input.id ?? crypto.randomUUID(),
    asset,
    assetClass: "crypto",
    market: "spot",
    side: "long",
    entry,
    exit: null,
    size,
    leverage: 1,
    fees: 0,
    stopLoss: null,
    takeProfit: null,
    openedAt: input.openedAt ?? new Date().toISOString(),
    closedAt: null,
    strategy: input.cluster === "devnet" ? SOLANA_DEVNET_STRATEGY : SOLANA_STRATEGY,
    emotion: "",
    mistake: "",
    notes: notes.slice(0, 5000),
    screenshot: null,
    coinId,
  });
}
