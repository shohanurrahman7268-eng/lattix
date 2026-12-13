import { isAddress } from "@/lib/evm/abi";
import { NATIVE_TOKEN } from "@/lib/evm/chains";
import { isNativeToken, type EvmToken } from "@/lib/evm/tokens";
import { formatUnits, isSlippageBps, minAmountOut } from "@/lib/swap/math";
import { ROUTER_ADDRESS_THIS, TESTNET_DEX, UNISWAP_FEE_TIERS } from "@/lib/testnet/contracts";
import {
  decodeQuoteAmountOut,
  encodeExactInputSingle,
  encodeMulticall,
  encodeQuoteExactInputSingle,
  encodeUnwrapWeth,
  encodeWethDeposit,
  encodeWethWithdraw,
} from "@/lib/testnet/encode";

export type TestnetKind = "wrap" | "unwrap" | "uniswap-v3";

export type TestnetQuoteCode = "unsupported" | "amount" | "slippage" | "same-token" | "no-pool" | "rpc";

export class TestnetQuoteError extends Error {
  constructor(
    readonly code: TestnetQuoteCode,
    message: string,
  ) {
    super(message);
  }
}

export interface RpcReader {
  call(to: string, data: string): Promise<string>;
  estimateGas?(tx: { from?: string; to: string; data?: string; value?: bigint }): Promise<bigint>;
  gasPrice?(): Promise<bigint>;
}

/** A quote is only an amount and a route. The transaction is built later with the real recipient. */
export interface TestnetPlan {
  kind: TestnetKind;
  chainKey: string;
  tokenIn: string;
  tokenOut: string;
  amountIn: string;
  amountOut: string;
  minAmountOut: string;
  fee: number | null;
  router: string;
  approvalToken: string | null;
  nativeIn: boolean;
  nativeOut: boolean;
  priceImpactPct: number | null;
  gas: string;
  gasNative: string;
}

export interface BuiltTestnetTx {
  to: string;
  data: string;
  value: string;
}

function isQuoteRevert(error: unknown): boolean {
  const message = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return /revert|execution|vm exception|invalid opcode|panic|require\(/.test(message);
}

type TokenKind = "native" | "weth" | "erc20";

function classify(token: EvmToken, weth: string): TokenKind {
  if (token.native || isNativeToken(token.address)) return "native";
  if (token.address.toLowerCase() === weth.toLowerCase()) return "weth";
  return "erc20";
}

function poolToken(token: EvmToken, kind: TokenKind, weth: string): string {
  return kind === "native" ? weth : token.address;
}

export async function planTestnetSwap(input: {
  chainKey: string;
  sell: EvmToken;
  buy: EvmToken;
  amountIn: bigint;
  slippageBps: number;
  rpc?: RpcReader;
  from?: string;
}): Promise<TestnetPlan> {
  const dex = TESTNET_DEX[input.chainKey];
  if (!dex) throw new TestnetQuoteError("unsupported", "Unsupported testnet.");
  if (input.amountIn <= 0n) throw new TestnetQuoteError("amount", "Amount is invalid.");
  if (!isSlippageBps(input.slippageBps)) throw new TestnetQuoteError("slippage", "Slippage must be between 0.01% and 50%.");
  const sellKind = classify(input.sell, dex.weth);
  const buyKind = classify(input.buy, dex.weth);
  const same =
    sellKind === buyKind &&
    (sellKind === "native" || input.sell.address.toLowerCase() === input.buy.address.toLowerCase());
  if (same || (sellKind === "native" && buyKind === "native")) {
    throw new TestnetQuoteError("same-token", "Choose two different tokens.");
  }

  if ((sellKind === "native" && buyKind === "weth") || (sellKind === "weth" && buyKind === "native")) {
    if (input.sell.decimals !== 18 || input.buy.decimals !== 18) {
      throw new TestnetQuoteError("unsupported", "WETH wrap expects 18 decimals.");
    }
    const kind = sellKind === "native" ? "wrap" : "unwrap";
    return attachGas(wrapPlan(input.chainKey, dex.weth, input.amountIn, kind), input);
  }

  const tokenIn = poolToken(input.sell, sellKind, dex.weth);
  const tokenOut = poolToken(input.buy, buyKind, dex.weth);
  if (!isAddress(tokenIn) || !isAddress(tokenOut)) throw new TestnetQuoteError("unsupported", "Token address is invalid.");
  if (tokenIn.toLowerCase() === tokenOut.toLowerCase()) throw new TestnetQuoteError("same-token", "Choose two different tokens.");
  const rpc = input.rpc;
  if (!rpc) throw new TestnetQuoteError("rpc", "A testnet RPC is required to quote this pair.");

  const quotes = await Promise.all(
    UNISWAP_FEE_TIERS.map(async (fee) => {
      try {
        const data = encodeQuoteExactInputSingle({ tokenIn, tokenOut, amountIn: input.amountIn, fee });
        const result = await rpc.call(dex.quoterV2, data);
        return { fee, amountOut: decodeQuoteAmountOut(result), error: null as "revert" | "transport" | null };
      } catch (error) {
        return { fee, amountOut: 0n, error: isQuoteRevert(error) ? ("revert" as const) : ("transport" as const) };
      }
    }),
  );
  let best: { fee: number; amountOut: bigint } | null = null;
  let sawRevert = false;
  let sawTransport = false;
  for (const quote of quotes) {
    if (quote.error === "revert") sawRevert = true;
    if (quote.error === "transport") sawTransport = true;
    if (quote.amountOut <= 0n) continue;
    if (!best || quote.amountOut > best.amountOut) best = { fee: quote.fee, amountOut: quote.amountOut };
  }
  if (!best) {
    if (sawRevert || !sawTransport) throw new TestnetQuoteError("no-pool", "No pool.");
    throw new TestnetQuoteError("rpc", "Testnet RPC unavailable.");
  }

  const plan: TestnetPlan = {
    kind: "uniswap-v3",
    chainKey: input.chainKey,
    tokenIn,
    tokenOut,
    amountIn: input.amountIn.toString(),
    amountOut: best.amountOut.toString(),
    minAmountOut: minAmountOut(best.amountOut, input.slippageBps).toString(),
    fee: best.fee,
    router: dex.swapRouter02,
    approvalToken: sellKind === "native" ? null : input.sell.address,
    nativeIn: sellKind === "native",
    nativeOut: buyKind === "native",
    priceImpactPct: null,
    gas: "0",
    gasNative: "0",
  };
  return attachGas(plan, input);
}

function wrapPlan(chainKey: string, weth: string, amountIn: bigint, kind: "wrap" | "unwrap"): TestnetPlan {
  return {
    kind,
    chainKey,
    tokenIn: kind === "wrap" ? NATIVE_TOKEN : weth,
    tokenOut: kind === "wrap" ? weth : NATIVE_TOKEN,
    amountIn: amountIn.toString(),
    amountOut: amountIn.toString(),
    minAmountOut: amountIn.toString(),
    fee: null,
    router: weth,
    approvalToken: null,
    nativeIn: kind === "wrap",
    nativeOut: kind === "unwrap",
    priceImpactPct: 0,
    gas: "0",
    gasNative: "0",
  };
}

async function attachGas(plan: TestnetPlan, input: { rpc?: RpcReader; from?: string }): Promise<TestnetPlan> {
  if (!input.rpc?.estimateGas || !input.rpc.gasPrice) return plan;
  const from = input.from && isAddress(input.from) ? input.from : undefined;
  try {
    const tx = buildTestnetTransaction(plan, from ?? "0x0000000000000000000000000000000000000001");
    const gas = await input.rpc.estimateGas({
      from,
      to: tx.to,
      data: tx.data,
      value: BigInt(tx.value),
    });
    if (gas <= 0n) return plan;
    const price = await input.rpc.gasPrice();
    return { ...plan, gas: gas.toString(), gasNative: (gas * price).toString() };
  } catch {
    return plan;
  }
}

/**
 * Sepolia's base fee is often a few wei, so a 6-decimal ETH fee renders as 0.
 * Show the ETH amount when it is visible, and the measured gas limit otherwise.
 */
export function formatNetworkFee(gas: string, gasNative: string): string | null {
  if (/^\d+$/.test(gasNative) && gasNative !== "0") {
    const eth = formatUnits(BigInt(gasNative), 18, 6);
    if (eth !== "0") return `~${eth} ETH`;
  }
  if (/^\d+$/.test(gas) && gas !== "0") return `${gas} gas`;
  return null;
}

/** Adds headroom so a slightly moving base fee does not make a valid quote fail in the wallet. */
export function bufferedGas(gas: string): string | undefined {
  if (!/^\d+$/.test(gas) || gas === "0") return undefined;
  return ((BigInt(gas) * 12n) / 10n).toString();
}

/** Builds the exact transaction the wallet will be asked to sign. Does not invent a hash. */
export function buildTestnetTransaction(plan: TestnetPlan, recipient: string): BuiltTestnetTx {
  if (!isAddress(recipient)) throw new Error("Wallet address is invalid.");
  const amountIn = BigInt(plan.amountIn);
  const minOut = BigInt(plan.minAmountOut);
  if (plan.kind === "wrap") {
    return { to: plan.router, data: encodeWethDeposit(), value: plan.amountIn };
  }
  if (plan.kind === "unwrap") {
    return { to: plan.router, data: encodeWethWithdraw(amountIn), value: "0" };
  }
  if (plan.fee == null) throw new Error("Uniswap route is missing a fee tier.");
  const exact = encodeExactInputSingle({
    tokenIn: plan.tokenIn,
    tokenOut: plan.tokenOut,
    fee: plan.fee,
    recipient: plan.nativeOut ? ROUTER_ADDRESS_THIS : recipient,
    amountIn,
    amountOutMinimum: minOut,
  });
  if (plan.nativeOut) {
    return { to: plan.router, data: encodeMulticall([exact, encodeUnwrapWeth(minOut, recipient)]), value: "0" };
  }
  return { to: plan.router, data: exact, value: plan.nativeIn ? plan.amountIn : "0" };
}
