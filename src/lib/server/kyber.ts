import { chainByKey } from "@/lib/evm/chains";
import { isAddress } from "@/lib/evm/abi";
import { exchangesFromRoute, isSlippageBps, minAmountOut, priceImpactPct } from "@/lib/swap/math";

const KYBER = "https://aggregator-api.kyberswap.com";

export interface KyberQuote {
  chain: string;
  tokenIn: string;
  tokenOut: string;
  amountIn: string;
  amountOut: string;
  minAmountOut: string;
  amountInUsd: number | null;
  amountOutUsd: number | null;
  priceImpactPct: number | null;
  gas: string;
  gasUsd: number | null;
  router: string;
  exchanges: string[];
  routeSummary: unknown;
}

export interface BuiltSwap {
  router: string;
  calldata: string;
  value: string;
  amountOut: string;
  gas: string;
}

async function kyber(path: string, init?: RequestInit): Promise<unknown> {
  const response = await fetch(`${KYBER}${path}`, {
    ...init,
    headers: {
      accept: "application/json",
      "content-type": "application/json",
      "user-agent": "Lattix/1.0",
      "x-client-id": "lattix",
      ...(init?.headers ?? {}),
    },
  });
  if (!response.ok) throw new Error(`KyberSwap request failed (${response.status})`);
  const body = (await response.json()) as { code?: number; message?: string; data?: unknown };
  if (body.code !== 0 || body.data == null) throw new Error("KyberSwap did not return a route.");
  return body.data;
}

function usd(value: unknown): number | null {
  const parsed = typeof value === "string" || typeof value === "number" ? Number(value) : Number.NaN;
  return Number.isFinite(parsed) ? parsed : null;
}

export async function quoteKyber(input: {
  chain: string;
  tokenIn: string;
  tokenOut: string;
  amountIn: string;
  slippageBps: number;
}): Promise<KyberQuote> {
  if (!chainByKey(input.chain)) throw new Error("Unsupported chain.");
  if (!isAddress(input.tokenIn) || !isAddress(input.tokenOut)) throw new Error("Token address is invalid.");
  if (input.tokenIn.toLowerCase() === input.tokenOut.toLowerCase()) throw new Error("Choose two different tokens.");
  if (!/^\d+$/.test(input.amountIn) || input.amountIn === "0") throw new Error("Amount is invalid.");
  if (!isSlippageBps(input.slippageBps)) throw new Error("Slippage must be between 0.01% and 50%.");
  const params = new URLSearchParams({
    tokenIn: input.tokenIn,
    tokenOut: input.tokenOut,
    amountIn: input.amountIn,
  });
  const data = (await kyber(`/${input.chain}/api/v1/routes?${params.toString()}`)) as { routeSummary?: Record<string, unknown> };
  const summary = data.routeSummary;
  if (!summary || typeof summary.amountOut !== "string" || typeof summary.routerAddress !== "string") {
    throw new Error("KyberSwap did not return a route.");
  }
  const amountOut = BigInt(summary.amountOut);
  const amountInUsd = usd(summary.amountInUsd);
  const amountOutUsd = usd(summary.amountOutUsd);
  return {
    chain: input.chain,
    tokenIn: input.tokenIn,
    tokenOut: input.tokenOut,
    amountIn: input.amountIn,
    amountOut: summary.amountOut,
    minAmountOut: minAmountOut(amountOut, input.slippageBps).toString(),
    amountInUsd,
    amountOutUsd,
    priceImpactPct: priceImpactPct(amountInUsd, amountOutUsd),
    gas: typeof summary.gas === "string" || typeof summary.gas === "number" ? String(summary.gas) : "0",
    gasUsd: usd(summary.gasUsd),
    router: summary.routerAddress,
    exchanges: exchangesFromRoute(summary.route),
    routeSummary: summary,
  };
}

export async function buildKyber(input: {
  chain: string;
  routeSummary: unknown;
  sender: string;
  recipient: string;
  slippageBps: number;
}): Promise<BuiltSwap> {
  if (!chainByKey(input.chain)) throw new Error("Unsupported chain.");
  if (!isAddress(input.sender) || !isAddress(input.recipient)) throw new Error("Wallet address is invalid.");
  if (!isSlippageBps(input.slippageBps)) throw new Error("Slippage must be between 0.01% and 50%.");
  if (!input.routeSummary || typeof input.routeSummary !== "object") throw new Error("Quote expired. Request a new one.");
  const data = (await kyber(`/${input.chain}/api/v1/route/build`, {
    method: "POST",
    body: JSON.stringify({
      routeSummary: input.routeSummary,
      sender: input.sender,
      recipient: input.recipient,
      slippageTolerance: input.slippageBps,
    }),
  })) as Record<string, unknown>;
  const calldata = typeof data.data === "string" ? data.data : "";
  const router = typeof data.routerAddress === "string" ? data.routerAddress : "";
  if (!calldata.startsWith("0x") || !isAddress(router)) throw new Error("KyberSwap did not return a transaction.");
  return {
    router,
    calldata,
    value: typeof data.transactionValue === "string" ? data.transactionValue : "0",
    amountOut: typeof data.amountOut === "string" ? data.amountOut : "0",
    gas: typeof data.gas === "string" || typeof data.gas === "number" ? String(data.gas) : "0",
  };
}
