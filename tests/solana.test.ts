import { Keypair, SystemInstruction, Transaction } from "@solana/web3.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET as marketsRoute } from "@/app/api/market/markets/route";
import { isTestnetTrade } from "@/lib/testnet/journal";
import { SOLANA_FAUCET, isSolanaAddress, solanaExplorerLinks, solanaExplorerUrls } from "@/lib/solana/chains";
import { isSolanaDevnetTrade, isSolanaTrade, solanaJournalTrade } from "@/lib/solana/journal";
import { jupiterImpactPercent, normalizeJupiterQuote, tokenUsd } from "@/lib/solana/quote";
import { parseBlockhash, parseLamports, parseMintDecimals, parseSignatureStatus, parseSplBalance } from "@/lib/solana/rpc";
import { SOLANA_MAINNET_TOKENS, SOLANA_SPOTLIGHT_IDS } from "@/lib/solana/tokens";
import { compileTransaction, planDevnetSwap, unwrapInstructions, wrapInstructions } from "@/lib/solana/wrap";
import { getCoinsByIds, getMarkets, getSolanaContract, parseSolanaContract, resetMarketCache } from "@/lib/server/coingecko";
import { buildJupiterSwap, quoteJupiter } from "@/lib/server/jupiter";
import { callSolanaRpc } from "@/lib/server/solana-rpc";
import { VersionedTransaction, MessageV0, SystemProgram } from "@solana/web3.js";

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const WSOL = "So11111111111111111111111111111111111111112";
const SIGNATURE = "1".repeat(88);
const routeContext = { params: Promise.resolve({}) };

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

afterEach(() => {
  resetMarketCache();
  delete process.env.COINGECKO_API_KEY;
});

describe("Solana quotes, devnet wrap, and journal", () => {
  it("lists mainnet mints and devnet explorer links", () => {
    expect(SOLANA_MAINNET_TOKENS.map((token) => token.symbol)).toEqual(["SOL", "USDC", "JUP", "BONK", "WIF"]);
    for (const token of SOLANA_MAINNET_TOKENS) expect(isSolanaAddress(token.mint)).toBe(true);
    expect(isSolanaAddress("0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48")).toBe(false);
    expect(SOLANA_FAUCET).toBe("https://faucet.solana.com");
    expect(solanaExplorerUrls("mainnet", SIGNATURE)).toEqual({
      solscan: `https://solscan.io/tx/${SIGNATURE}`,
      explorer: `https://explorer.solana.com/tx/${SIGNATURE}`,
    });
    expect(solanaExplorerUrls("devnet", SIGNATURE)?.solscan).toBe(`https://solscan.io/tx/${SIGNATURE}?cluster=devnet`);
    expect(solanaExplorerUrls("mainnet", "nope")).toBeNull();
    expect(SOLANA_SPOTLIGHT_IDS).toContain("jupiter-exchange-solana");
  });

  it("normalizes a Jupiter quote and converts price impact to percent", () => {
    expect(jupiterImpactPercent("0.0000544654654055510310569309")).toBeCloseTo(0.005446546540555103);
    const quote = normalizeJupiterQuote(
      {
        inputMint: WSOL,
        outputMint: USDC,
        inAmount: "10000000",
        outAmount: "583459",
        otherAmountThreshold: "580542",
        priceImpactPct: "0.0000544654654055510310569309",
        swapUsdValue: "0.58340004634728",
        routePlan: [{ swapInfo: { label: "Meteora DLMM" }, percent: 100 }],
      },
      { inputMint: WSOL, outputMint: USDC, amount: "10000000", slippageBps: 50 },
    );
    expect(quote.outAmount).toBe("583459");
    expect(quote.otherAmountThreshold).toBe("580542");
    expect(quote.route).toEqual(["Meteora DLMM"]);
    expect(quote.swapUsdValue).toBeCloseTo(0.5834);
    expect(quote.priceImpactPct).toBeCloseTo(0.0054465);
    expect(tokenUsd(10_000_000n, 9, 150)).toBeCloseTo(1.5);
    expect(() => normalizeJupiterQuote({ outAmount: "1" }, { inputMint: WSOL, outputMint: WSOL, amount: "1", slippageBps: 50 })).toThrow(
      /different tokens/,
    );
  });

  it("builds a signable devnet wrap and a partial unwrap", () => {
    const owner = Keypair.generate().publicKey;
    const wrap = planDevnetSwap({ sellNative: true, buyNative: false, amount: 1_000_000_000n });
    expect(wrap).toMatchObject({ kind: "wrap", amountOut: "1000000000", priceImpactPct: 0, route: "SOL → WSOL" });
    const created = wrapInstructions(owner.toBase58(), 1_000_000_000n, true);
    expect(created).toHaveLength(3);
    expect(created[0]?.programId.toBase58()).toBe("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");
    expect(SystemInstruction.decodeTransfer(created[1]!).lamports).toBe(1_000_000_000n);
    expect(Buffer.from(created[2]!.data)[0]).toBe(17);

    const partial = unwrapInstructions(owner.toBase58(), 500_000_000n, 2_000_000_000n, true);
    expect(partial).toHaveLength(4);
    expect(Buffer.from(partial[0]!.data)[0]).toBe(9);
    expect(SystemInstruction.decodeTransfer(partial[2]!).lamports).toBe(1_500_000_000n);
    expect(unwrapInstructions(owner.toBase58(), 2_000_000_000n, 2_000_000_000n, true)).toHaveLength(1);
    expect(() => unwrapInstructions(owner.toBase58(), 1n, 0n, false)).toThrow(/wrapped SOL/);
    expect(() => planDevnetSwap({ sellNative: false, buyNative: false, amount: 1n })).toThrow(/WSOL/);

    const bytes = compileTransaction(owner.toBase58(), "11111111111111111111111111111111", created);
    const tx = Transaction.from(bytes);
    expect(tx.instructions).toHaveLength(3);
    expect(tx.feePayer?.equals(owner)).toBe(true);
  });

  it("logs a Solana fill with explorer links and keeps it out of the EVM testnet tag", () => {
    const trade = solanaJournalTrade({
      cluster: "mainnet",
      sellSymbol: "SOL",
      buySymbol: "USDC",
      amountIn: 1_000_000_000n,
      amountOut: 1_000_000n,
      sellDecimals: 9,
      buyDecimals: 6,
      txSignature: SIGNATURE,
      routeLabel: "Meteora DLMM",
      buyCoinId: "usd-coin",
      amountInUsd: 150,
      openedAt: "2026-12-13T00:00:00.000Z",
    });
    expect(trade.strategy).toBe("Solana");
    expect(trade.coinId).toBe("usd-coin");
    expect(trade.entry).toBe(150);
    expect(trade.size).toBe(1);
    expect(trade.notes).toContain(`https://solscan.io/tx/${SIGNATURE}`);
    expect(solanaExplorerLinks(trade.notes).explorer).toBe(`https://explorer.solana.com/tx/${SIGNATURE}`);
    expect(isSolanaTrade(trade)).toBe(true);
    expect(isSolanaDevnetTrade(trade)).toBe(false);
    expect(isTestnetTrade(trade)).toBe(false);

    const devnet = solanaJournalTrade({
      cluster: "devnet",
      sellSymbol: "SOL",
      buySymbol: "WSOL",
      amountIn: 1_000_000_000n,
      amountOut: 1_000_000_000n,
      sellDecimals: 9,
      buyDecimals: 9,
      txSignature: SIGNATURE,
      routeLabel: "SOL → WSOL",
      openedAt: "2026-12-13T00:00:00.000Z",
    });
    expect(devnet.strategy).toBe("Solana Devnet");
    expect(devnet.coinId).toBeNull();
    expect(devnet.entry).toBe(1);
    expect(devnet.notes).toContain("cluster=devnet");
    expect(isSolanaDevnetTrade(devnet)).toBe(true);
    expect(isTestnetTrade(devnet)).toBe(false);
    expect(isSolanaTrade({ strategy: "Testnet", notes: "Testnet · Sepolia" })).toBe(false);
    expect(() => solanaJournalTrade({ ...devnet, cluster: "devnet", txSignature: "0x" + "ab".repeat(32), amountIn: 1n, amountOut: 1n, sellSymbol: "SOL", buySymbol: "WSOL", sellDecimals: 9, buyDecimals: 9, routeLabel: "SOL → WSOL" })).toThrow(/signature/);
  });

  it("parses Solana RPC results and refuses open relay methods", async () => {
    expect(parseLamports({ value: 42 })).toBe(42n);
    expect(parseSplBalance({ value: [{ account: { data: { parsed: { info: { tokenAmount: { amount: "15" } } } } } }] })).toBe(15n);
    expect(parseSplBalance({ value: [] })).toBe(0n);
    expect(parseMintDecimals({ value: { data: { parsed: { type: "mint", info: { decimals: 6 } } } } })).toBe(6);
    expect(() => parseMintDecimals({ value: null })).toThrow(/mint/);
    expect(parseBlockhash({ value: { blockhash: "1".repeat(32), lastValidBlockHeight: 9 } }).lastValidBlockHeight).toBe(9);
    expect(parseSignatureStatus({ value: [{ confirmationStatus: "confirmed", err: null }] })).toBe("confirmed");
    expect(parseSignatureStatus({ value: [{ err: { InstructionError: [0, "Custom"] } }] })).toBe("failed");
    expect(parseSignatureStatus({ value: [null] })).toBe("pending");

    const fetchMock = vi.fn();
    await expect(callSolanaRpc("devnet", "getProgramAccounts", [], { fetch: fetchMock as typeof fetch })).rejects.toThrow(/not allowed/);
    expect(fetchMock).not.toHaveBeenCalled();
    fetchMock.mockResolvedValueOnce(jsonResponse({ jsonrpc: "2.0", id: 1, result: { value: 7 } }));
    await expect(callSolanaRpc("devnet", "getBalance", [WSOL, { commitment: "confirmed" }], { fetch: fetchMock as typeof fetch })).resolves.toEqual({
      value: 7,
    });
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("https://api.devnet.solana.com");
  });

  it("proxies Jupiter quote and swap and checks the transaction bytes", async () => {
    const payer = Keypair.generate();
    const message = MessageV0.compile({
      payerKey: payer.publicKey,
      recentBlockhash: "11111111111111111111111111111111",
      instructions: [SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: payer.publicKey, lamports: 1 })],
      addressLookupTableAccounts: [],
    });
    const unsigned = Buffer.from(new VersionedTransaction(message).serialize()).toString("base64");
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes("/quote")) {
        return jsonResponse({
          inputMint: WSOL,
          outputMint: USDC,
          inAmount: "1000",
          outAmount: "2000",
          otherAmountThreshold: "1900",
          priceImpactPct: "0",
          routePlan: [],
        });
      }
      return jsonResponse({ swapTransaction: unsigned, lastValidBlockHeight: 10 });
    });
    const quote = await quoteJupiter({ inputMint: WSOL, outputMint: USDC, amount: "1000", slippageBps: 50 }, { fetch: fetchMock as typeof fetch });
    expect(quote.outAmount).toBe("2000");
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("https://lite-api.jup.ag/swap/v1/quote");
    const swap = await buildJupiterSwap({ quoteResponse: quote.quoteResponse, userPublicKey: payer.publicKey.toBase58() }, { fetch: fetchMock as typeof fetch });
    expect(swap.transaction).toBe(unsigned);
    expect(swap.lastValidBlockHeight).toBe(10);
    VersionedTransaction.deserialize(Buffer.from(swap.transaction, "base64"));
    await expect(buildJupiterSwap({ quoteResponse: quote.quoteResponse, userPublicKey: payer.publicKey.toBase58() }, { fetch: vi.fn(async () => jsonResponse({ swapTransaction: "aaaa" })) as typeof fetch })).rejects.toThrow(/transaction/);
  });

  it("loads the Solana CoinGecko category, spotlight, and contract metadata", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes("/coins/solana/contract/")) return jsonResponse({ status: { error_code: 404 } }, 404);
      if (String(url).includes("ids=")) {
        return jsonResponse([
          { id: "bonk", symbol: "bonk", name: "Bonk", image: "", current_price: 0.00002, market_cap: 1, total_volume: 1, price_change_percentage_24h: 3 },
          { id: "solana", symbol: "sol", name: "Solana", image: "", current_price: 150, market_cap: 1, total_volume: 1, price_change_percentage_24h: 1 },
        ]);
      }
      return jsonResponse([
        { id: "bonk", symbol: "bonk", name: "Bonk", image: "", current_price: 0.00002, market_cap: 1, total_volume: 1, price_change_percentage_24h: 3 },
      ]);
    });
    const env = { COINGECKO_API_KEY: "test-key" };
    const markets = await getMarkets(1, { fetch: fetchMock as typeof fetch, env }, "solana-ecosystem");
    expect(markets.data?.coins[0]?.id).toBe("bonk");
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("category=solana-ecosystem");
    expect(String(fetchMock.mock.calls[0]?.[0])).not.toContain("category=ethereum");

    resetMarketCache();
    const spotlight = await getCoinsByIds(["solana", "bonk"], { fetch: fetchMock as typeof fetch, env });
    expect(spotlight.data?.coins.map((coin) => coin.id)).toEqual(["solana", "bonk"]);

    const parsed = parseSolanaContract({
      id: "bonk",
      symbol: "bonk",
      name: "Bonk",
      image: { small: "https://assets.coingecko.com/bonk.png" },
      market_data: { current_price: { usd: 0.00002 }, market_cap: { usd: 10 }, total_volume: { usd: 4 }, price_change_percentage_24h: 3 },
      detail_platforms: { solana: { decimal_place: 5 } },
    });
    expect(parsed).toMatchObject({ id: "bonk", price: 0.00002, decimals: 5, image: "https://assets.coingecko.com/bonk.png" });

    resetMarketCache();
    const missing = await getSolanaContract(USDC, { fetch: fetchMock as typeof fetch, env });
    expect(missing.data?.coin).toBeNull();
    const denied = await marketsRoute(new Request("http://lattix.test/api/market/markets?category=ethereum"), routeContext);
    expect(denied.status).toBe(400);
  });
});
