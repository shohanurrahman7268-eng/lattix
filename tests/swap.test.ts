import { describe, expect, it } from "vitest";
import { decodeUint, encodeAllowanceCall, encodeApprove, isAddress } from "@/lib/evm/abi";
import { chainByKey } from "@/lib/evm/chains";
import {
  exchangesFromRoute,
  formatUnits,
  impactLevel,
  minAmountOut,
  parseUnits,
  priceImpactPct,
  shortAddress,
} from "@/lib/swap/math";

describe("swap math and calldata", () => {
  it("parses and formats token amounts", () => {
    expect(parseUnits("1.5", 6)).toBe(1_500_000n);
    expect(parseUnits("1.23456789", 6)).toBeNull();
    expect(parseUnits("nope", 18)).toBeNull();
    expect(formatUnits(1_500_000n, 6)).toBe("1.5");
    expect(formatUnits(1444297981n, 6, 2)).toBe("1444.29");
  });

  it("computes minimum received and price impact", () => {
    expect(minAmountOut(1_000_000n, 50)).toBe(995_000n);
    expect(priceImpactPct(100, 97)).toBeCloseTo(3);
    expect(impactLevel(0.4)).toBe("ok");
    expect(impactLevel(2)).toBe("warn");
    expect(impactLevel(8)).toBe("high");
    expect(priceImpactPct(0, 1)).toBeNull();
  });

  it("encodes an exact-amount approve and reads the allowance word", () => {
    const spender = "0x6131B5fae19EA4f9D964eAc0408E4408b66337b5";
    const owner = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
    const data = encodeApprove(spender, 1500000n);
    expect(data.startsWith("0x095ea7b3")).toBe(true);
    expect(data.slice(10, 74)).toBe(spender.toLowerCase().replace(/^0x/, "").padStart(64, "0"));
    expect(decodeUint(data.slice(74))).toBe(1500000n);
    const call = encodeAllowanceCall(owner, spender);
    expect(call.startsWith("0xdd62ed3e")).toBe(true);
    expect(isAddress("0x1234")).toBe(false);
    expect(shortAddress(spender)).toBe("0x6131…37b5");
  });

  it("lists the DEX venues on a Kyber route", () => {
    const names = exchangesFromRoute([[{ exchange: "uniswap" }, { exchange: "uniswap" }, { exchange: "curve" }]]);
    expect(names).toEqual(["uniswap", "curve"]);
    expect(chainByKey("base")?.id).toBe(8453);
    expect(chainByKey("mainnet")).toBeUndefined();
  });
});
