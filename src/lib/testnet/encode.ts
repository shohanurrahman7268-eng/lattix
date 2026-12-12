import { isAddress } from "@/lib/evm/abi";

function word(value: string): string {
  return value.toLowerCase().replace(/^0x/, "").padStart(64, "0");
}

function uintWord(value: bigint): string {
  if (value < 0n) throw new Error("uint cannot be negative");
  return value.toString(16).padStart(64, "0");
}

/** WETH9 deposit(). ETH is sent as msg.value. */
export function encodeWethDeposit(): string {
  return "0xd0e30db0";
}

/** WETH9 withdraw(uint256). */
export function encodeWethWithdraw(amount: bigint): string {
  return `0x2e1a7d4d${uintWord(amount)}`;
}

/**
 * SwapRouter02 exactInputSingle((address,address,uint24,address,uint256,uint256,uint160)).
 * sqrtPriceLimitX96 is left at 0, which means no price limit.
 */
export function encodeExactInputSingle(params: {
  tokenIn: string;
  tokenOut: string;
  fee: number;
  recipient: string;
  amountIn: bigint;
  amountOutMinimum: bigint;
}): string {
  if (!isAddress(params.tokenIn) || !isAddress(params.tokenOut) || !isAddress(params.recipient)) {
    throw new Error("Swap address is invalid.");
  }
  if (!Number.isInteger(params.fee) || params.fee < 0 || params.fee > 1_000_000) throw new Error("Fee tier is invalid.");
  return (
    "0x04e45aaf" +
    word(params.tokenIn) +
    word(params.tokenOut) +
    uintWord(BigInt(params.fee)) +
    word(params.recipient) +
    uintWord(params.amountIn) +
    uintWord(params.amountOutMinimum) +
    uintWord(0n)
  );
}

/** QuoterV2 quoteExactInputSingle((address,address,uint256,uint24,uint160)). */
export function encodeQuoteExactInputSingle(params: {
  tokenIn: string;
  tokenOut: string;
  amountIn: bigint;
  fee: number;
}): string {
  if (!isAddress(params.tokenIn) || !isAddress(params.tokenOut)) throw new Error("Quote address is invalid.");
  if (!Number.isInteger(params.fee) || params.fee < 0 || params.fee > 1_000_000) throw new Error("Fee tier is invalid.");
  return (
    "0xc6a5026a" +
    word(params.tokenIn) +
    word(params.tokenOut) +
    uintWord(params.amountIn) +
    uintWord(BigInt(params.fee)) +
    uintWord(0n)
  );
}

/** First return word of quoteExactInputSingle is amountOut. */
export function decodeQuoteAmountOut(hex: string): bigint {
  const body = hex.trim().replace(/^0x/, "");
  if (body.length < 64 || !/^[0-9a-fA-F]+$/.test(body)) return 0n;
  return BigInt(`0x${body.slice(0, 64)}`);
}

/** PeripheryPayments.unwrapWETH9(uint256,address). */
export function encodeUnwrapWeth(amountMinimum: bigint, recipient: string): string {
  if (!isAddress(recipient)) throw new Error("Recipient is invalid.");
  return `0x49404b7c${uintWord(amountMinimum)}${word(recipient)}`;
}

/** SwapRouter02 multicall(bytes[]). Offsets follow the ABI spec for a dynamic array of bytes. */
export function encodeMulticall(calls: string[]): string {
  if (calls.length === 0) throw new Error("Multicall needs at least one call.");
  const bodies = calls.map((call) => {
    const body = call.trim().replace(/^0x/, "").toLowerCase();
    if (body.length === 0 || body.length % 2 !== 0 || !/^[0-9a-f]+$/.test(body)) throw new Error("Calldata is invalid.");
    return body;
  });
  let cursor = 32 * (1 + bodies.length);
  const offsets: bigint[] = [];
  const tails: string[] = [];
  for (const body of bodies) {
    offsets.push(BigInt(cursor));
    const padded = body.padEnd(Math.ceil(body.length / 64) * 64, "0");
    tails.push(uintWord(BigInt(body.length / 2)) + padded);
    cursor += 32 + padded.length / 2;
  }
  return (
    "0xac9650d8" +
    uintWord(32n) +
    uintWord(BigInt(bodies.length)) +
    offsets.map((offset) => uintWord(offset)).join("") +
    tails.join("")
  );
}
