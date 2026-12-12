import { describe, expect, it } from "vitest";
import { chainById, chainByKey, explorerTx, testnetByKey } from "@/lib/evm/chains";
import { tokensFor } from "@/lib/evm/tokens";
import { TESTNET_DEX, feeTierLabel } from "@/lib/testnet/contracts";
import {
  decodeQuoteAmountOut,
  encodeExactInputSingle,
  encodeMulticall,
  encodeQuoteExactInputSingle,
  encodeUnwrapWeth,
  encodeWethDeposit,
  encodeWethWithdraw,
} from "@/lib/testnet/encode";
import { isTestnetTrade, testnetJournalTrade } from "@/lib/testnet/journal";
import { readTestnetRpc } from "@/lib/server/testnet-rpc";
import { bufferedGas, buildTestnetTransaction, formatNetworkFee, planTestnetSwap, TestnetQuoteError, type RpcReader } from "@/lib/testnet/swap";

const RECIPIENT = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
const TX = `0x${"ab".repeat(32)}`;

function word(value: bigint): string {
  return value.toString(16).padStart(64, "0");
}

describe("testnet chains and calldata", () => {
  it("keeps Sepolia out of the mainnet Kyber chain list", () => {
    expect(chainByKey("sepolia")).toBeUndefined();
    expect(chainByKey("base-sepolia")).toBeUndefined();
    expect(chainByKey("arbitrum-sepolia")).toBeUndefined();
    expect(chainByKey("ethereum")?.id).toBe(1);
    expect(testnetByKey("sepolia")).toMatchObject({ id: 11155111, explorer: "https://sepolia.etherscan.io" });
    expect(testnetByKey("base-sepolia")).toMatchObject({ id: 84532, explorer: "https://sepolia.basescan.org" });
    expect(testnetByKey("arbitrum-sepolia")).toMatchObject({ id: 421614, explorer: "https://sepolia.arbiscan.io" });
    expect(chainById(11155111)?.faucet).toContain("http");
    expect(explorerTx(testnetByKey("sepolia")!, TX)).toBe(`https://sepolia.etherscan.io/tx/${TX}`);
  });

  it("encodes a WETH9 wrap and unwrap", () => {
    expect(encodeWethDeposit()).toBe("0xd0e30db0");
    const withdraw = encodeWethWithdraw(10n ** 18n);
    expect(withdraw.startsWith("0x2e1a7d4d")).toBe(true);
    expect(withdraw.slice(10)).toBe(word(10n ** 18n));
  });

  it("encodes Uniswap V3 exact input and a multicall unwrap", () => {
    const weth = TESTNET_DEX.sepolia!.weth;
    const usdc = TESTNET_DEX.sepolia!.usdc;
    const exact = encodeExactInputSingle({
      tokenIn: weth,
      tokenOut: usdc,
      fee: 500,
      recipient: RECIPIENT,
      amountIn: 10n ** 18n,
      amountOutMinimum: 1_990_000n,
    });
    expect(exact.startsWith("0x04e45aaf")).toBe(true);
    expect(exact).toContain(weth.toLowerCase().replace(/^0x/, "").padStart(64, "0"));
    expect(exact).toContain(word(500n));
    expect(exact.endsWith(word(0n))).toBe(true);

    const quote = encodeQuoteExactInputSingle({ tokenIn: weth, tokenOut: usdc, amountIn: 10n ** 18n, fee: 3000 });
    expect(quote.startsWith("0xc6a5026a")).toBe(true);
    expect(decodeQuoteAmountOut(`0x${word(2_000_000n)}${word(0n)}`)).toBe(2_000_000n);

    const unwrap = encodeUnwrapWeth(1_990_000n, RECIPIENT);
    expect(unwrap.startsWith("0x49404b7c")).toBe(true);
    const multi = encodeMulticall(["0xd0e30db0"]);
    expect(multi.startsWith("0xac9650d8")).toBe(true);
    expect(multi).toContain("d0e30db0");
    expect(multi).toContain(word(4n));
    expect(feeTierLabel(500)).toBe("0.05%");
    expect(feeTierLabel(3000)).toBe("0.3%");
    expect(bufferedGas("1000")).toBe("1200");
    expect(bufferedGas("0")).toBeUndefined();
    expect(formatNetworkFee("21000", (21_000n * 1_000_000_000n).toString())).toBe("~0.000021 ETH");
    expect(formatNetworkFee("35498", (35_498n * 17n).toString())).toBe("35498 gas");
    expect(formatNetworkFee("0", "0")).toBeNull();
  });
});

describe("testnet quotes", () => {
  const tokens = tokensFor("sepolia");
  const eth = tokens[0]!;
  const weth = tokens[1]!;
  const usdc = tokens[2]!;

  it("quotes ETH to WETH 1:1 without an RPC and builds a deposit", async () => {
    const plan = await planTestnetSwap({
      chainKey: "sepolia",
      sell: eth,
      buy: weth,
      amountIn: 10n ** 18n,
      slippageBps: 50,
    });
    expect(plan.kind).toBe("wrap");
    expect(plan.amountOut).toBe(plan.amountIn);
    expect(plan.minAmountOut).toBe(plan.amountIn);
    expect(plan.priceImpactPct).toBe(0);
    expect(plan.approvalToken).toBeNull();
    const tx = buildTestnetTransaction(plan, RECIPIENT);
    expect(tx.to.toLowerCase()).toBe(TESTNET_DEX.sepolia!.weth.toLowerCase());
    expect(tx.data).toBe("0xd0e30db0");
    expect(tx.value).toBe((10n ** 18n).toString());
  });

  it("builds an unwrap and a USDC to ETH multicall", async () => {
    const unwrap = await planTestnetSwap({
      chainKey: "base-sepolia",
      sell: tokensFor("base-sepolia")[1]!,
      buy: tokensFor("base-sepolia")[0]!,
      amountIn: 5n * 10n ** 17n,
      slippageBps: 100,
    });
    expect(unwrap.kind).toBe("unwrap");
    expect(buildTestnetTransaction(unwrap, RECIPIENT).data.startsWith("0x2e1a7d4d")).toBe(true);

    const rpc: RpcReader = {
      async call() {
        return `0x${word(10n ** 18n)}`;
      },
    };
    const plan = await planTestnetSwap({
      chainKey: "sepolia",
      sell: usdc,
      buy: eth,
      amountIn: 2_000_000n,
      slippageBps: 50,
      rpc,
    });
    expect(plan.kind).toBe("uniswap-v3");
    expect(plan.nativeOut).toBe(true);
    expect(plan.approvalToken?.toLowerCase()).toBe(usdc.address.toLowerCase());
    expect(plan.router.toLowerCase()).toBe(TESTNET_DEX.sepolia!.swapRouter02.toLowerCase());
    expect(plan.minAmountOut).toBe(((10n ** 18n * 9950n) / 10000n).toString());
    const tx = buildTestnetTransaction(plan, RECIPIENT);
    expect(tx.value).toBe("0");
    expect(tx.data.startsWith("0xac9650d8")).toBe(true);
    expect(tx.data).toContain("49404b7c");
    expect(tx.data).toContain("0000000000000000000000000000000000000002");
  });

  it("picks the Uniswap fee tier with the best real amount and reports an empty pool", async () => {
    const rpc: RpcReader = {
      async call(_to, data) {
        const body = data.replace(/^0x/, "");
        const fee = Number(BigInt(`0x${body.slice(8 + 64 * 3, 8 + 64 * 4)}`));
        const amount = fee === 3000 ? 2_000_000n : 1_000_000n;
        return `0x${word(amount)}`;
      },
    };
    const plan = await planTestnetSwap({
      chainKey: "arbitrum-sepolia",
      sell: tokensFor("arbitrum-sepolia")[0]!,
      buy: tokensFor("arbitrum-sepolia")[2]!,
      amountIn: 10n ** 18n,
      slippageBps: 50,
      rpc,
    });
    expect(plan.fee).toBe(3000);
    expect(plan.amountOut).toBe("2000000");
    expect(plan.nativeIn).toBe(true);
    expect(plan.approvalToken).toBeNull();
    const tx = buildTestnetTransaction(plan, RECIPIENT);
    expect(tx.data.startsWith("0x04e45aaf")).toBe(true);
    expect(tx.value).toBe((10n ** 18n).toString());

    const empty: RpcReader = {
      async call() {
        throw new Error("execution reverted");
      },
    };
    await expect(
      planTestnetSwap({ chainKey: "sepolia", sell: eth, buy: usdc, amountIn: 10n ** 18n, slippageBps: 50, rpc: empty }),
    ).rejects.toMatchObject({ code: "no-pool" });

    const down: RpcReader = {
      async call() {
        throw new Error("Failed to fetch");
      },
    };
    await expect(
      planTestnetSwap({ chainKey: "sepolia", sell: eth, buy: usdc, amountIn: 10n ** 18n, slippageBps: 50, rpc: down }),
    ).rejects.toBeInstanceOf(TestnetQuoteError);
    await expect(
      planTestnetSwap({ chainKey: "sepolia", sell: eth, buy: usdc, amountIn: 10n ** 18n, slippageBps: 50, rpc: down }),
    ).rejects.toMatchObject({ code: "rpc" });
  });
});

describe("testnet rpc proxy", () => {
  it("refuses mainnet chains and transaction methods", async () => {
    await expect(readTestnetRpc("ethereum", "eth_gasPrice", [])).rejects.toThrow(/unsupported testnet/i);
    await expect(readTestnetRpc("sepolia", "eth_sendTransaction", [])).rejects.toThrow(/not allowed/i);
  });
});

describe("testnet journal tag", () => {
  it("saves a confirmed fill as a Testnet trade and rejects a fake hash", () => {
    const trade = testnetJournalTrade({
      id: "6f1e1b3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b",
      sellSymbol: "ETH",
      buySymbol: "WETH",
      amountIn: 10n ** 18n,
      amountOut: 10n ** 18n,
      sellDecimals: 18,
      buyDecimals: 18,
      chainName: "Ethereum Sepolia",
      routeLabel: "WETH9 deposit",
      txHash: TX,
      router: TESTNET_DEX.sepolia!.weth,
      gasNative: 21_000n * 1_000_000_000n,
      openedAt: "2026-12-12T16:00:00.000Z",
    });
    expect(trade.strategy).toBe("Testnet");
    expect(trade.notes.startsWith("Testnet · Ethereum Sepolia")).toBe(true);
    expect(trade.notes).toContain(TX);
    expect(trade.coinId).toBeNull();
    expect(trade.exit).toBeNull();
    expect(trade.entry).toBe(1);
    expect(trade.size).toBe(1);
    expect(isTestnetTrade(trade)).toBe(true);
    expect(isTestnetTrade({ strategy: "breakout", notes: "Mainnet fill" })).toBe(false);
    expect(() =>
      testnetJournalTrade({
        sellSymbol: "ETH",
        buySymbol: "WETH",
        amountIn: 1n,
        amountOut: 1n,
        sellDecimals: 18,
        buyDecimals: 18,
        chainName: "Ethereum Sepolia",
        routeLabel: "WETH9 deposit",
        txHash: "0xabc",
        router: TESTNET_DEX.sepolia!.weth,
        gasNative: 0n,
      }),
    ).toThrow(/hash/i);
  });
});
