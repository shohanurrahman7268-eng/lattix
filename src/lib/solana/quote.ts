import { isSolanaAddress } from "@/lib/solana/chains";
import { formatUnits, isSlippageBps } from "@/lib/swap/math";

export interface JupiterQuote {
  inputMint: string;
  outputMint: string;
  inAmount: string;
  outAmount: string;
  otherAmountThreshold: string;
  priceImpactPct: number | null;
  slippageBps: number;
  route: string[];
  swapUsdValue: number | null;
  quoteResponse: Record<string, unknown>;
}

export function assertJupiterQuoteRequest(input: {
  inputMint: string;
  outputMint: string;
  amount: string;
  slippageBps: number;
}): void {
  if (!isSolanaAddress(input.inputMint) || !isSolanaAddress(input.outputMint)) throw new Error("Token mint is invalid.");
  if (input.inputMint === input.outputMint) throw new Error("Choose two different tokens.");
  if (!/^\d+$/.test(input.amount) || input.amount === "0") throw new Error("Amount is invalid.");
  if (!isSlippageBps(input.slippageBps)) throw new Error("Slippage must be between 0.01% and 50%.");
}

/** Jupiter's priceImpactPct is a fraction. 0.01 means 1 percent. */
export function jupiterImpactPercent(value: unknown): number | null {
  const parsed = typeof value === "string" || typeof value === "number" ? Number(value) : Number.NaN;
  if (!Number.isFinite(parsed)) return null;
  return parsed * 100;
}

export function tokenUsd(amount: bigint, decimals: number, price: number | null | undefined): number | null {
  if (price == null || !(price > 0) || !Number.isFinite(price)) return null;
  const qty = Number(formatUnits(amount, decimals, 12));
  if (!Number.isFinite(qty) || qty < 0) return null;
  const usd = qty * price;
  return Number.isFinite(usd) ? usd : null;
}

function routeLabels(routePlan: unknown): string[] {
  if (!Array.isArray(routePlan)) return [];
  const names: string[] = [];
  for (const step of routePlan) {
    const label = (step as { swapInfo?: { label?: unknown } } | null)?.swapInfo?.label;
    if (typeof label === "string" && label && !names.includes(label)) names.push(label);
  }
  return names;
}

function usd(value: unknown): number | null {
  const parsed = typeof value === "string" || typeof value === "number" ? Number(value) : Number.NaN;
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

export function normalizeJupiterQuote(
  body: unknown,
  request: { inputMint: string; outputMint: string; amount: string; slippageBps: number },
): JupiterQuote {
  assertJupiterQuoteRequest(request);
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("Jupiter did not return a quote.");
  const row = body as Record<string, unknown>;
  if (row.inputMint !== request.inputMint || row.outputMint !== request.outputMint) {
    throw new Error("Jupiter returned a quote for a different pair.");
  }
  if (row.inAmount !== request.amount) throw new Error("Jupiter returned a quote for a different amount.");
  if (typeof row.outAmount !== "string" || !/^\d+$/.test(row.outAmount) || row.outAmount === "0") {
    throw new Error("No quote is available for that pair right now.");
  }
  const threshold =
    typeof row.otherAmountThreshold === "string" && /^\d+$/.test(row.otherAmountThreshold) ? row.otherAmountThreshold : row.outAmount;
  return {
    inputMint: request.inputMint,
    outputMint: request.outputMint,
    inAmount: request.amount,
    outAmount: row.outAmount,
    otherAmountThreshold: threshold,
    priceImpactPct: jupiterImpactPercent(row.priceImpactPct),
    slippageBps: request.slippageBps,
    route: routeLabels(row.routePlan),
    swapUsdValue: usd(row.swapUsdValue),
    quoteResponse: row,
  };
}

export function assertJupiterSwapRequest(input: { quoteResponse: unknown; userPublicKey: string }): Record<string, unknown> {
  if (!isSolanaAddress(input.userPublicKey)) throw new Error("Wallet address is invalid.");
  if (!input.quoteResponse || typeof input.quoteResponse !== "object" || Array.isArray(input.quoteResponse)) {
    throw new Error("Quote expired. Request a new one.");
  }
  const quote = input.quoteResponse as Record<string, unknown>;
  if (typeof quote.inputMint !== "string" || typeof quote.outputMint !== "string" || typeof quote.inAmount !== "string" || typeof quote.outAmount !== "string") {
    throw new Error("Quote expired. Request a new one.");
  }
  if (JSON.stringify(quote).length > 100_000) throw new Error("Quote expired. Request a new one.");
  return quote;
}
