"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useJournal } from "@/lib/client/journal";
import { useSession } from "@/lib/client/session";
import { decodeAbiString, decodeUint, encodeApprove, encodeBalanceCall, encodeDecimalsCall, encodeSymbolCall, isAddress } from "@/lib/evm/abi";
import { chainById, USDC_FAUCET, explorerTx, testnetByKey, TESTNET_CHAINS } from "@/lib/evm/chains";
import { callChain } from "@/lib/evm/rpc";
import { findToken, isNativeToken, tokensFor, type EvmToken } from "@/lib/evm/tokens";
import { sendTransaction, switchChain, tokenAllowance, waitForReceipt } from "@/lib/evm/wallet";
import { useI18n } from "@/lib/i18n";
import { formatUnits, impactLevel, parseUnits, shortAddress } from "@/lib/swap/math";
import { feeTierLabel } from "@/lib/testnet/contracts";
import { testnetJournalTrade } from "@/lib/testnet/journal";
import { bufferedGas, buildTestnetTransaction, formatNetworkFee, planTestnetSwap, TestnetQuoteError, type RpcReader, type TestnetPlan } from "@/lib/testnet/swap";
import { balanceLabel, balanceOf, Row, TokenPill, WalletBar, type ConnectedWallet } from "@/components/swap-ui";

const TX_HASH = /^0x[a-fA-F0-9]{64}$/;

function mined(status: string): boolean {
  try {
    return BigInt(status) === 1n;
  } catch {
    return false;
  }
}

export function TestnetSwap({ wallet }: { wallet: ConnectedWallet }) {
  const { copy } = useI18n();
  const params = useSearchParams();
  const { status } = useSession();
  const { save } = useJournal();
  const requested = params.get("chain");
  const [chainKey, setChainKey] = useState(requested && testnetByKey(requested) ? requested : "sepolia");
  const chain = testnetByKey(chainKey) ?? TESTNET_CHAINS[0]!;
  const tokens = tokensFor(chain.key);
  const [sell, setSell] = useState<EvmToken>(tokens[0]!);
  const [buy, setBuy] = useState<EvmToken>(tokens[1] ?? tokens[0]!);
  const [custom, setCustom] = useState("");
  const [amount, setAmount] = useState("");
  const [slippage, setSlippage] = useState("0.5");
  const [customSlippage, setCustomSlippage] = useState("");
  const [plan, setPlan] = useState<TestnetPlan | null>(null);
  const [quoteError, setQuoteError] = useState("");
  const [quoting, setQuoting] = useState(false);
  const [balances, setBalances] = useState<Record<string, bigint>>({});
  const [walletNative, setWalletNative] = useState<bigint | undefined>();
  const [phase, setPhase] = useState<"idle" | "approving" | "swapping" | "confirmed" | "failed">("idle");
  const [txHash, setTxHash] = useState("");
  const [statusText, setStatusText] = useState("");
  const [filled, setFilled] = useState<TestnetPlan | null>(null);
  const [loggedId, setLoggedId] = useState<string | null>(null);
  const [logging, setLogging] = useState(false);
  const [balanceTick, setBalanceTick] = useState(0);
  const swapGen = useRef(0);
  const tradeKey = `${chain.key}:${sell.address}:${buy.address}:${amount}:${slippage}:${customSlippage}`;

  useEffect(() => {
    swapGen.current += 1;
    setPhase("idle");
    setTxHash("");
    setLoggedId(null);
    setFilled(null);
    setStatusText("");
    setPlan(null);
    setQuoteError("");
    setQuoting(false);
  }, [tradeKey]);

  useEffect(() => {
    const list = tokensFor(chain.key);
    setSell(list[0]!);
    setBuy(list[1] ?? list[0]!);
    setPlan(null);
    setQuoteError("");
  }, [chain]);

  useEffect(() => {
    if (!wallet.provider || !wallet.account) {
      setWalletNative(undefined);
      return;
    }
    let cancel = false;
    void wallet.provider
      .request({ method: "eth_getBalance", params: [wallet.account, "latest"] })
      .then((hex) => {
        if (!cancel) setWalletNative(decodeUint(String(hex)));
      })
      .catch(() => {
        if (!cancel) setWalletNative(undefined);
      });
    return () => {
      cancel = true;
    };
  }, [balanceTick, wallet.account, wallet.chainId, wallet.provider]);

  useEffect(() => {
    if (!wallet.account) {
      setBalances({});
      return;
    }
    let cancel = false;
    const account = wallet.account;
    const load = async () => {
      const next: Record<string, bigint> = {};
      try {
        const nativeHex = await callChain(chain, wallet.provider, wallet.chainId, "eth_getBalance", [account, "latest"]);
        next.native = decodeUint(String(nativeHex));
      } catch {
        next.native = 0n;
      }
      for (const token of [sell, buy]) {
        if (token.native || isNativeToken(token.address)) continue;
        try {
          const hex = await callChain(chain, wallet.provider, wallet.chainId, "eth_call", [
            { to: token.address, data: encodeBalanceCall(account) },
            "latest",
          ]);
          next[token.address.toLowerCase()] = decodeUint(String(hex));
        } catch {
          next[token.address.toLowerCase()] = 0n;
        }
      }
      if (!cancel) setBalances(next);
    };
    void load();
    return () => {
      cancel = true;
    };
  }, [balanceTick, buy, chain, sell, wallet.account, wallet.chainId, wallet.provider]);

  const slippageBps = useMemo(() => {
    const raw = slippage === "custom" ? Number(customSlippage) : Number(slippage);
    if (!Number.isFinite(raw)) return null;
    return Math.round(raw * 100);
  }, [customSlippage, slippage]);

  const amountIn = parseUnits(amount, sell.decimals);
  const impact = plan?.priceImpactPct ?? null;
  const level = impactLevel(impact);
  const walletChain = wallet.chainId == null ? undefined : chainById(wallet.chainId);

  const reader = useMemo<RpcReader>(
    () => ({
      async call(to, data) {
        const result = await callChain(chain, wallet.provider, wallet.chainId, "eth_call", [{ to, data }, "latest"]);
        return String(result ?? "0x");
      },
      async estimateGas(tx) {
        const result = await callChain(chain, wallet.provider, wallet.chainId, "eth_estimateGas", [
          {
            from: tx.from,
            to: tx.to,
            data: tx.data,
            value: tx.value && tx.value > 0n ? `0x${tx.value.toString(16)}` : undefined,
          },
        ]);
        return decodeUint(String(result));
      },
      async gasPrice() {
        const result = await callChain(chain, wallet.provider, wallet.chainId, "eth_gasPrice", []);
        return decodeUint(String(result));
      },
    }),
    [chain, wallet.chainId, wallet.provider],
  );

  useEffect(() => {
    if (phase === "approving" || phase === "swapping" || phase === "confirmed") return;
    if (!amountIn || amountIn === 0n || !slippageBps || sell.address.toLowerCase() === buy.address.toLowerCase()) {
      setPlan(null);
      setQuoting(false);
      setQuoteError(sell.address.toLowerCase() === buy.address.toLowerCase() && amount ? copy.swap.sameToken : "");
      return;
    }
    setPlan(null);
    let cancel = false;
    const timer = window.setTimeout(() => {
      setQuoting(true);
      setQuoteError("");
      void planTestnetSwap({
        chainKey: chain.key,
        sell,
        buy,
        amountIn,
        slippageBps,
        rpc: reader,
        from: wallet.account ?? undefined,
      })
        .then((next) => {
          if (cancel) return;
          setPlan(next);
        })
        .catch((error: unknown) => {
          if (cancel) return;
          setPlan(null);
          setQuoteError(quoteMessage(error, copy.swap));
        })
        .finally(() => {
          if (!cancel) setQuoting(false);
        });
    }, 400);
    return () => {
      cancel = true;
      window.clearTimeout(timer);
      setQuoting(false);
    };
  }, [amount, amountIn, buy, chain.key, copy.swap, phase, reader, sell, slippageBps, wallet.account]);

  async function addCustom() {
    if (!isAddress(custom)) {
      setStatusText(copy.swap.badAddress);
      return;
    }
    const known = findToken(chain, custom);
    if (known) {
      setBuy(known);
      setCustom("");
      return;
    }
    try {
      const [symbolHex, decimalsHex] = await Promise.all([
        callChain(chain, wallet.provider, wallet.chainId, "eth_call", [{ to: custom, data: encodeSymbolCall() }, "latest"]),
        callChain(chain, wallet.provider, wallet.chainId, "eth_call", [{ to: custom, data: encodeDecimalsCall() }, "latest"]),
      ]);
      const decimals = Number(decodeUint(String(decimalsHex)));
      setBuy({
        address: custom,
        symbol: decodeAbiString(String(symbolHex)) || "ERC20",
        name: "Custom token",
        decimals: Number.isInteger(decimals) && decimals >= 0 && decimals <= 36 ? decimals : 18,
      });
      setCustom("");
    } catch {
      setStatusText(copy.swap.badAddress);
    }
  }

  async function onSwap() {
    if (!wallet.provider || !wallet.account || !plan || !amountIn || !slippageBps) return;
    const provider = wallet.provider;
    const account = wallet.account;
    const gen = swapGen.current + 1;
    swapGen.current = gen;
    setPhase("idle");
    setTxHash("");
    setLoggedId(null);
    setFilled(null);
    setStatusText("");
    try {
      if (wallet.chainId !== chain.id) {
        setStatusText(copy.swap.switching);
        await switchChain(provider, chain);
        const switched = await provider.request({ method: "eth_chainId" }).then((hex) => Number.parseInt(String(hex), 16));
        if (swapGen.current !== gen) return;
        if (switched !== chain.id) throw new Error(copy.swap.switching);
        wallet.onChainId(chain.id);
      }
      if (swapGen.current !== gen) return;
      const tx = buildTestnetTransaction(plan, account);
      if (plan.approvalToken) {
        const allowance = await tokenAllowance(provider, plan.approvalToken, account, tx.to);
        if (allowance < amountIn) {
          setPhase("approving");
          setStatusText(copy.swap.approving);
          const approval = await sendTransaction(provider, {
            from: account,
            to: plan.approvalToken,
            data: encodeApprove(tx.to, amountIn),
          });
          if (!TX_HASH.test(approval)) throw new Error(copy.swap.failed);
          if (swapGen.current !== gen) return;
          setTxHash(approval);
          const approvalReceipt = await waitForReceipt(provider, approval);
          if (swapGen.current !== gen) return;
          if (!mined(approvalReceipt.status)) throw new Error(copy.swap.failed);
        }
      }
      setPhase("swapping");
      setStatusText(copy.swap.swapping);
      const hash = await sendTransaction(provider, {
        from: account,
        to: tx.to,
        data: tx.data,
        value: tx.value,
        gas: bufferedGas(plan.gas),
      });
      if (!TX_HASH.test(hash)) throw new Error(copy.swap.failed);
      if (swapGen.current !== gen) return;
      setTxHash(hash);
      const receipt = await waitForReceipt(provider, hash);
      if (swapGen.current !== gen) return;
      if (!mined(receipt.status)) throw new Error(copy.swap.failed);
      setFilled(plan);
      setPhase("confirmed");
      setStatusText(copy.swap.confirmed);
      setBalanceTick((value) => value + 1);
    } catch (error) {
      if (swapGen.current !== gen) return;
      setPhase("failed");
      setStatusText(error instanceof Error ? error.message : copy.swap.failed);
    }
  }

  async function logTrade() {
    const executed = filled ?? plan;
    if (!executed || status !== "unlocked" || !TX_HASH.test(txHash) || phase !== "confirmed") return;
    setLogging(true);
    try {
      const trade = testnetJournalTrade({
        sellSymbol: sell.symbol,
        buySymbol: buy.symbol,
        amountIn: BigInt(executed.amountIn),
        amountOut: BigInt(executed.amountOut),
        sellDecimals: sell.decimals,
        buyDecimals: buy.decimals,
        chainName: chain.name,
        routeLabel: routeLabel(executed, copy.swap),
        txHash,
        router: executed.router,
        gasNative: BigInt(executed.gasNative),
      });
      await save(trade);
      setLoggedId(trade.id);
      setStatusText(copy.swap.logged);
    } catch (error) {
      setStatusText(error instanceof Error ? error.message : copy.swap.failed);
    } finally {
      setLogging(false);
    }
  }

  function flipTokens() {
    setSell(buy);
    setBuy(sell);
    setPlan(null);
  }

  const expected = plan ? formatUnits(BigInt(plan.amountOut), buy.decimals, 6) : "0.0";
  const route = plan ? routeLabel(plan, copy.swap) : "";
  const gasLabel = plan ? formatNetworkFee(plan.gas, plan.gasNative) ?? copy.swap.gasWallet : copy.swap.gasWallet;
  const mismatched = Boolean(wallet.account && wallet.chainId !== chain.id);

  return (
    <>
      <div className="testnet-banner space-y-2">
        <p className="text-lg font-bold">{copy.swap.testnetBannerTitle}</p>
        <p>{copy.swap.testnetBanner}</p>
        <p className="flex flex-wrap gap-x-4 gap-y-1">
          {chain.faucet ? (
            <a className="font-semibold underline" href={chain.faucet} target="_blank" rel="noreferrer">
              {copy.swap.faucet}
            </a>
          ) : null}
          <a className="font-semibold underline" href={USDC_FAUCET} target="_blank" rel="noreferrer">
            {copy.swap.usdcFaucet}
          </a>
        </p>
        {mismatched ? <p>{copy.swap.walletMismatch}</p> : null}
      </div>
      <div className="flex justify-end">
        <select className="pill-select" aria-label={copy.swap.chain} value={chain.key} onChange={(event) => setChainKey(event.target.value)}>
          {TESTNET_CHAINS.map((item) => (
            <option key={item.key} value={item.key}>
              {item.name}
            </option>
          ))}
        </select>
      </div>
      <WalletBar
        wallets={wallet.wallets}
        account={wallet.account}
        chainId={wallet.chainId}
        native={wallet.chainId === chain.id ? balances.native : walletNative}
        nativeSymbol={walletChain?.nativeSymbol}
        onConnect={(item) => void wallet.onConnect(item).catch((error: unknown) => setStatusText(error instanceof Error ? error.message : copy.swap.failed))}
        onDisconnect={wallet.onDisconnect}
      />
      <section className="swap-card space-y-0" data-testnet="true">
        <div className="swap-leg">
          <div className="flex items-center justify-between gap-3 text-base text-muted">
            <span>{copy.swap.sell}</span>
            <span>{balanceLabel(balanceOf(balances, sell), sell)}</span>
          </div>
          <div className="swap-row mt-2 flex items-center justify-between gap-3">
            <input className="amount-input" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.0" aria-label={copy.swap.amount} />
            <TokenPill token={sell} tokens={tokens} onChange={setSell} />
          </div>
        </div>
        <button type="button" className="flip-btn" aria-label="Flip tokens" onClick={flipTokens}>
          ↕
        </button>
        <div className="swap-leg">
          <div className="flex items-center justify-between gap-3 text-base text-muted">
            <span>{copy.swap.buy}</span>
            <span>{balanceLabel(balanceOf(balances, buy), buy)}</span>
          </div>
          <div className="swap-row mt-2 flex items-center justify-between gap-3">
            <p className="amount-readout">{quoting ? "…" : expected}</p>
            <TokenPill token={buy} tokens={tokens} onChange={setBuy} />
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-base text-muted">{copy.swap.slippage}</span>
          {["0.5", "1", "custom"].map((value) => (
            <button key={value} type="button" className={`btn ${slippage === value ? "btn-primary" : "btn-ghost"}`} onClick={() => setSlippage(value)}>
              {value === "custom" ? copy.swap.customSlippage : `${value}%`}
            </button>
          ))}
          {slippage === "custom" ? (
            <input className="pill-input w-24" value={customSlippage} onChange={(event) => setCustomSlippage(event.target.value)} placeholder="0.3" aria-label={copy.swap.customSlippage} />
          ) : null}
        </div>
        {plan && (plan.kind === "wrap" || plan.kind === "unwrap") ? <p className="mt-3 text-base text-muted">{copy.swap.wrapSlippage}</p> : null}
        <div className="mt-3 flex flex-wrap gap-2">
          <input className="pill-input min-w-0 flex-1" placeholder={copy.swap.custom} value={custom} onChange={(event) => setCustom(event.target.value)} />
          <button type="button" className="btn btn-ghost" onClick={() => void addCustom()}>
            {copy.swap.addToken}
          </button>
        </div>
        {plan ? (
          <div className="mt-4 space-y-2 border-t border-line pt-4 text-base">
            <Row label={copy.swap.minimum} value={`${formatUnits(BigInt(plan.minAmountOut), buy.decimals)} ${buy.symbol}`} />
            <Row label={copy.swap.impact} value={impact == null ? "—" : `${impact.toFixed(2)}%`} warn={level !== "ok"} />
            <Row label={copy.swap.route} value={route} />
            <Row label={copy.swap.gas} value={gasLabel} />
            <Row label={copy.swap.router} value={shortAddress(plan.router)} />
          </div>
        ) : null}
        {quoting ? <p className="mt-3 text-base text-muted">{copy.swap.quoting}</p> : null}
        {quoteError ? <p className="alert mt-3">{quoteError}</p> : null}
        <button
          type="button"
          className="btn btn-primary btn-block mt-4"
          disabled={!wallet.account || !plan || quoting || plan.amountIn !== (amountIn?.toString() ?? "") || phase === "approving" || phase === "swapping"}
          onClick={() => void onSwap()}
        >
          {phase === "approving" ? copy.swap.approving : phase === "swapping" ? copy.swap.swapping : copy.swap.swap}
        </button>
      </section>
      {statusText ? <p className={phase === "failed" ? "alert" : "ok-banner"}>{statusText}</p> : null}
      {TX_HASH.test(txHash) ? (
        <a className="text-base font-semibold text-mint" href={explorerTx(chain, txHash)} target="_blank" rel="noreferrer">
          {copy.swap.explorer}
        </a>
      ) : null}
      {phase === "confirmed" && TX_HASH.test(txHash) ? (
        loggedId ? (
          <Link href={`/trades/${loggedId}`} className="btn btn-ghost">
            {copy.swap.openEntry}
          </Link>
        ) : (
          <button type="button" className="btn btn-ghost" disabled={status !== "unlocked" || logging} onClick={() => void logTrade()}>
            {status !== "unlocked" ? copy.swap.unlockFirst : logging ? copy.swap.logging : copy.swap.log}
          </button>
        )
      ) : null}
      <p className="text-base leading-7 text-muted">{copy.swap.testnetNotice}</p>
    </>
  );
}

function routeLabel(plan: TestnetPlan, swap: { routeWrap: string; routeUnwrap: string; routeUniswap: string }): string {
  if (plan.kind === "wrap") return swap.routeWrap;
  if (plan.kind === "unwrap") return swap.routeUnwrap;
  return `${swap.routeUniswap} ${feeTierLabel(plan.fee ?? 0)}`;
}

function quoteMessage(
  error: unknown,
  swap: { noPool: string; rpcFailed: string; sameToken: string; badSlippage: string; quoteFailed: string },
): string {
  if (error instanceof TestnetQuoteError) {
    if (error.code === "no-pool") return swap.noPool;
    if (error.code === "rpc") return swap.rpcFailed;
    if (error.code === "same-token") return swap.sameToken;
    if (error.code === "slippage") return swap.badSlippage;
  }
  return swap.quoteFailed;
}
