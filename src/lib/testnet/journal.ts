import { formatUnits } from "@/lib/swap/math";
import { tradeSchema, type Trade } from "@/lib/trades/types";

export const TESTNET_STRATEGY = "Testnet";

export function isTestnetTrade(trade: { strategy: string; notes: string }): boolean {
  return trade.strategy.trim().toLowerCase() === "testnet" || /^\s*testnet\b/i.test(trade.notes);
}

/** Price of one bought token, denominated in the sold token. */
export function fillPrice(amountIn: bigint, inDecimals: number, amountOut: bigint, outDecimals: number): number {
  const input = Number(formatUnits(amountIn, inDecimals, 12));
  const output = Number(formatUnits(amountOut, outDecimals, 12));
  if (!(input > 0) || !(output > 0)) throw new Error("Amount is too small to log.");
  const price = input / output;
  if (!Number.isFinite(price) || price <= 0) throw new Error("Amount is too small to log.");
  return price;
}

export function testnetJournalTrade(input: {
  id?: string;
  sellSymbol: string;
  buySymbol: string;
  amountIn: bigint;
  amountOut: bigint;
  sellDecimals: number;
  buyDecimals: number;
  chainName: string;
  routeLabel: string;
  txHash: string;
  router: string;
  gasNative: bigint;
  openedAt?: string;
}): Trade {
  if (!/^0x[a-fA-F0-9]{64}$/.test(input.txHash)) throw new Error("A confirmed transaction hash is required.");
  const size = Number(formatUnits(input.amountOut, input.buyDecimals, 8));
  if (!Number.isFinite(size) || size <= 0) throw new Error("Amount is too small to log.");
  const asset = `${input.sellSymbol}/${input.buySymbol}`.trim().slice(0, 32);
  if (!asset || asset === "/") throw new Error("Pair is missing.");
  const feeNote =
    input.gasNative > 0n ? ` Network fee ${formatUnits(input.gasNative, 18, 6)} ETH (testnet).` : "";
  const notes = `Testnet · ${input.chainName} · ${input.routeLabel} · Tx ${input.txHash} · Router ${input.router}.${feeNote}`;
  return tradeSchema.parse({
    id: input.id ?? crypto.randomUUID(),
    asset,
    assetClass: "crypto",
    market: "spot",
    side: "long",
    entry: fillPrice(input.amountIn, input.sellDecimals, input.amountOut, input.buyDecimals),
    exit: null,
    size,
    leverage: 1,
    fees: 0,
    stopLoss: null,
    takeProfit: null,
    openedAt: input.openedAt ?? new Date().toISOString(),
    closedAt: null,
    strategy: TESTNET_STRATEGY,
    emotion: "",
    mistake: "",
    notes: notes.slice(0, 5000),
    screenshot: null,
    coinId: null,
  });
}
