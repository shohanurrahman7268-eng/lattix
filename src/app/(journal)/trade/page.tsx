"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useSession } from "@/lib/client/session";
import { encodeApprove, isAddress } from "@/lib/evm/abi";
import { EVM_CHAINS, explorerTx, type EvmChain } from "@/lib/evm/chains";
import { findToken, isNativeToken, tokensFor, type EvmToken } from "@/lib/evm/tokens";
import {
  connectWallet,
  discoverWallets,
  nativeBalance,
  readChainId,
  readTokenMeta,
  sendTransaction,
  switchChain,
  tokenAllowance,
  tokenBalance,
  waitForReceipt,
  type DiscoveredWallet,
  type Eip1193Provider,
} from "@/lib/evm/wallet";
import { useI18n, useTitle } from "@/lib/i18n";
import type { KyberQuote } from "@/lib/server/kyber";
import { formatUnits, impactLevel, parseUnits, shortAddress } from "@/lib/swap/math";

export default function TradePage() {
  return (
    <Suspense fallback={null}>
      <SwapScreen />
    </Suspense>
  );
}

function SwapScreen() {
  const { copy } = useI18n();
  const params = useSearchParams();
  const router = useRouter();
  const { status } = useSession();
  useTitle(copy.swap.title);
  const [wallets, setWallets] = useState<DiscoveredWallet[]>([]);
  const [provider, setProvider] = useState<Eip1193Provider | null>(null);
  const [account, setAccount] = useState<string | null>(null);
  const [chainId, setChainId] = useState<number | null>(null);
  const [chainKey, setChainKey] = useState(params.get("chain") || "ethereum");
  const chain = EVM_CHAINS.find((item) => item.key === chainKey) ?? EVM_CHAINS[0]!;
  const tokens = tokensFor(chain.key);
  const [sell, setSell] = useState<EvmToken>(tokens[0]!);
  const [buy, setBuy] = useState<EvmToken>(tokens[2] ?? tokens[1]!);
  const [custom, setCustom] = useState("");
  const [amount, setAmount] = useState("");
  const [slippage, setSlippage] = useState("0.5");
  const [customSlippage, setCustomSlippage] = useState("");
  const [quote, setQuote] = useState<KyberQuote | null>(null);
  const [quoteError, setQuoteError] = useState("");
  const [quoting, setQuoting] = useState(false);
  const [balances, setBalances] = useState<Record<string, bigint>>({});
  const [phase, setPhase] = useState<"idle" | "approving" | "swapping" | "confirmed" | "failed">("idle");
  const [txHash, setTxHash] = useState("");
  const [statusText, setStatusText] = useState("");
  const [ackImpact, setAckImpact] = useState(false);

  useEffect(() => {
    void discoverWallets().then(setWallets);
  }, []);

  useEffect(() => {
    const list = tokensFor(chain.key);
    const wantedBuy = params.get("buy");
    const nextSell = list[0]!;
    const nextBuy = (wantedBuy && findToken(chain, wantedBuy)) || list.find((token) => token.symbol === "USDC") || list[1]!;
    setSell(nextSell);
    setBuy(nextBuy);
    setQuote(null);
  }, [chain, params]);

  useEffect(() => {
    if (!provider) return;
    const onAccounts = (...args: unknown[]) => {
      const accounts = args[0] as string[];
      setAccount(accounts?.[0] ?? null);
    };
    const onChain = (...args: unknown[]) => setChainId(Number.parseInt(String(args[0]), 16));
    provider.on?.("accountsChanged", onAccounts);
    provider.on?.("chainChanged", onChain);
    return () => {
      provider.removeListener?.("accountsChanged", onAccounts);
      provider.removeListener?.("chainChanged", onChain);
    };
  }, [provider]);

  useEffect(() => {
    if (!provider || !account) return;
    let cancel = false;
    const load = async () => {
      const next: Record<string, bigint> = {};
      next.native = await nativeBalance(provider, account);
      for (const token of [sell, buy]) {
        if (token.native) continue;
        try {
          next[token.address.toLowerCase()] = await tokenBalance(provider, token.address, account);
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
  }, [account, buy, provider, sell]);

  const slippageBps = useMemo(() => {
    const raw = slippage === "custom" ? Number(customSlippage) : Number(slippage);
    if (!Number.isFinite(raw)) return null;
    return Math.round(raw * 100);
  }, [customSlippage, slippage]);

  const amountIn = parseUnits(amount, sell.decimals);
  const impact = quote?.priceImpactPct ?? null;
  const level = impactLevel(impact);
  const walletChain = chainId == null ? undefined : EVM_CHAINS.find((item) => item.id === chainId);

  useEffect(() => {
    if (!amountIn || amountIn === 0n || !slippageBps || sell.address.toLowerCase() === buy.address.toLowerCase()) {
      setQuote(null);
      return;
    }
    const timer = window.setTimeout(() => {
      setQuoting(true);
      setQuoteError("");
      void fetch("/api/swap/quote", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          chain: chain.key,
          tokenIn: sell.address,
          tokenOut: buy.address,
          amountIn: amountIn.toString(),
          slippageBps,
        }),
      })
        .then((response) => response.json() as Promise<{ available: boolean; quote?: KyberQuote; error?: string }>)
        .then((body) => {
          if (!body.available || !body.quote) {
            setQuote(null);
            setQuoteError(body.error || copy.swap.quoteFailed);
            return;
          }
          setQuote(body.quote);
        })
        .catch(() => setQuoteError(copy.swap.quoteFailed))
        .finally(() => setQuoting(false));
    }, 400);
    return () => window.clearTimeout(timer);
  }, [amountIn, buy.address, chain.key, copy.swap.quoteFailed, sell.address, slippageBps]);

  async function chooseWallet(wallet: DiscoveredWallet) {
    const address = await connectWallet(wallet.provider);
    setProvider(wallet.provider);
    setAccount(address);
    setChainId(await readChainId(wallet.provider));
  }

  async function addCustom() {
    if (!provider || !isAddress(custom)) {
      setStatusText(copy.swap.badAddress);
      return;
    }
    const known = findToken(chain, custom);
    const meta = known ?? { address: custom, ...(await readTokenMeta(provider, custom)), name: "Custom token" };
    setBuy({ ...meta, address: custom });
    setCustom("");
  }

  async function onSwap() {
    if (!provider || !account || !quote || !amountIn || !slippageBps) return;
    if (level === "high" && !ackImpact) return;
    setPhase("idle");
    setTxHash("");
    setStatusText("");
    try {
      if (!walletChain || walletChain.id !== chain.id) {
        setStatusText(copy.swap.switching);
        await switchChain(provider, chain);
        setChainId(chain.id);
      }
      const built = await fetch("/api/swap/build", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          chain: chain.key,
          routeSummary: quote.routeSummary,
          sender: account,
          recipient: account,
          slippageBps,
        }),
      }).then((response) => response.json() as Promise<{ available: boolean; swap?: { router: string; calldata: string; value: string; gas: string }; error?: string }>);
      if (!built.available || !built.swap) throw new Error(built.error || copy.swap.quoteFailed);
      if (!isNativeToken(sell.address)) {
        const allowance = await tokenAllowance(provider, sell.address, account, built.swap.router);
        if (allowance < amountIn) {
          setPhase("approving");
          setStatusText(copy.swap.approving);
          const approval = await sendTransaction(provider, {
            from: account,
            to: sell.address,
            data: encodeApprove(built.swap.router, amountIn),
          });
          setTxHash(approval);
          const receipt = await waitForReceipt(provider, approval);
          if (receipt.status !== "0x1") throw new Error(copy.swap.failed);
        }
      }
      setPhase("swapping");
      setStatusText(copy.swap.swapping);
      const hash = await sendTransaction(provider, {
        from: account,
        to: built.swap.router,
        data: built.swap.calldata,
        value: built.swap.value,
        gas: built.swap.gas,
      });
      setTxHash(hash);
      const receipt = await waitForReceipt(provider, hash);
      if (receipt.status !== "0x1") throw new Error(copy.swap.failed);
      setPhase("confirmed");
      setStatusText(copy.swap.confirmed);
    } catch (error) {
      setPhase("failed");
      setStatusText(error instanceof Error ? error.message : copy.swap.failed);
    }
  }

  function logTrade() {
    if (!quote || status !== "unlocked") return;
    const out = formatUnits(BigInt(quote.amountOut), buy.decimals, 8);
    const entry = quote.amountOutUsd && Number(out) > 0 ? quote.amountOutUsd / Number(out) : undefined;
    const search = new URLSearchParams({
      asset: `${sell.symbol}/${buy.symbol}`,
      side: "long",
      market: "spot",
      size: out,
      notes: `KyberSwap on ${chain.name}. Tx ${txHash}. Router ${quote.router}.`,
    });
    if (entry && Number.isFinite(entry) && entry > 0) search.set("entry", String(entry));
    if (quote.gasUsd && quote.gasUsd > 0) search.set("fees", String(quote.gasUsd));
    router.push(`/trades/new?${search.toString()}`);
  }

  const expected = quote ? formatUnits(BigInt(quote.amountOut), buy.decimals, 6) : "0.0";

  function flipTokens() {
    setSell(buy);
    setBuy(sell);
    setQuote(null);
  }

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-3xl font-bold">{copy.swap.title}</h1>
        <select className="pill-select" aria-label={copy.swap.chain} value={chain.key} onChange={(event) => setChainKey(event.target.value)}>
          {EVM_CHAINS.map((item) => (
            <option key={item.key} value={item.key}>
              {item.name}
            </option>
          ))}
        </select>
      </div>
      <WalletBar
        wallets={wallets}
        account={account}
        chainId={chainId}
        native={balances.native}
        nativeSymbol={walletChain?.nativeSymbol}
        onConnect={(wallet) => void chooseWallet(wallet).catch((error: unknown) => setStatusText(error instanceof Error ? error.message : copy.swap.failed))}
        onDisconnect={() => {
          setProvider(null);
          setAccount(null);
          setChainId(null);
        }}
      />
      <section className="swap-card space-y-0">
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
        <div className="mt-3 flex flex-wrap gap-2">
          <input className="pill-input min-w-0 flex-1" placeholder={copy.swap.custom} value={custom} onChange={(event) => setCustom(event.target.value)} />
          <button type="button" className="btn btn-ghost" onClick={() => void addCustom()}>
            {copy.swap.addToken}
          </button>
        </div>
        {quote ? (
          <div className="mt-4 space-y-2 border-t border-line pt-4 text-base">
            <Row label={copy.swap.minimum} value={`${formatUnits(BigInt(quote.minAmountOut), buy.decimals)} ${buy.symbol}`} />
            <Row label={copy.swap.impact} value={impact == null ? "—" : `${impact.toFixed(2)}%`} warn={level !== "ok"} />
            <Row label={copy.swap.route} value={quote.exchanges.join(" → ") || "—"} />
            <Row label={copy.swap.gas} value={quote.gasUsd == null ? quote.gas : `~$${quote.gasUsd.toFixed(2)}`} />
            <Row label={copy.swap.router} value={shortAddress(quote.router)} />
          </div>
        ) : null}
        {level !== "ok" ? <p className="alert mt-3">{level === "high" ? copy.swap.impactHigh : copy.swap.impactWarn}</p> : null}
        {level === "high" ? (
          <label className="mt-3 flex items-start gap-2 text-base">
            <input type="checkbox" className="mt-1" checked={ackImpact} onChange={(event) => setAckImpact(event.target.checked)} />
            {copy.swap.impactAck}
          </label>
        ) : null}
        {quoting ? <p className="mt-3 text-base text-muted">{copy.swap.quoting}</p> : null}
        {quoteError ? <p className="alert mt-3">{quoteError}</p> : null}
        <button type="button" className="btn btn-primary btn-block mt-4" disabled={!account || !quote || phase === "approving" || phase === "swapping" || (level === "high" && !ackImpact)} onClick={() => void onSwap()}>
          {phase === "approving" ? copy.swap.approving : phase === "swapping" ? copy.swap.swapping : copy.swap.swap}
        </button>
      </section>
      {statusText ? <p className={phase === "failed" ? "alert" : "ok-banner"}>{statusText}</p> : null}
      {txHash && walletChain ? (
        <a className="text-base font-semibold text-mint" href={explorerTx(walletChain.id === chain.id ? chain : walletChain, txHash)} target="_blank" rel="noreferrer">
          {copy.swap.explorer}
        </a>
      ) : null}
      {phase === "confirmed" ? (
        <button type="button" className="btn btn-ghost" disabled={status !== "unlocked"} onClick={logTrade}>
          {status === "unlocked" ? copy.swap.log : copy.swap.unlockFirst}
        </button>
      ) : null}
      <p className="text-base leading-7 text-muted">{copy.swap.notice}</p>
    </div>
  );
}

function balanceOf(balances: Record<string, bigint>, token: EvmToken): bigint | undefined {
  if (token.native) return balances.native;
  return balances[token.address.toLowerCase()];
}

function balanceLabel(balance: bigint | undefined, token: EvmToken): string {
  if (balance == null) return "";
  return formatUnits(balance, token.decimals, 4);
}

function WalletBar({
  wallets,
  account,
  chainId,
  native,
  nativeSymbol,
  onConnect,
  onDisconnect,
}: {
  wallets: DiscoveredWallet[];
  account: string | null;
  chainId: number | null;
  native?: bigint;
  nativeSymbol?: string;
  onConnect: (wallet: DiscoveredWallet) => void;
  onDisconnect: () => void;
}) {
  const { copy } = useI18n();
  const chain = chainId == null ? undefined : EVM_CHAINS.find((item) => item.id === chainId);
  if (!account) {
    return (
      <section className="card flex flex-wrap items-center gap-2">
        <p className="text-base text-muted">{wallets.length ? copy.swap.pickWallet : copy.swap.noWallet}</p>
        {wallets.map((wallet) => (
          <button key={wallet.uuid} type="button" className="btn btn-primary" onClick={() => onConnect(wallet)}>
            {wallet.name}
          </button>
        ))}
      </section>
    );
  }
  return (
    <section className="card flex flex-wrap items-center justify-between gap-3">
      <div>
        <p className="text-lg font-bold">{shortAddress(account)}</p>
        <p className="text-base text-muted">
          {chain?.name ?? copy.swap.unknownNetwork}
          {native != null && nativeSymbol ? ` · ${formatUnits(native, 18, 4)} ${nativeSymbol}` : ""}
        </p>
      </div>
      <div className="flex gap-2">
        <button type="button" className="btn btn-ghost" onClick={() => void navigator.clipboard.writeText(account)}>
          {copy.swap.copy}
        </button>
        <button type="button" className="btn btn-ghost" onClick={onDisconnect}>
          {copy.swap.disconnect}
        </button>
      </div>
    </section>
  );
}

function TokenPill({
  token,
  tokens,
  onChange,
}: {
  token: EvmToken;
  tokens: EvmToken[];
  onChange: (token: EvmToken) => void;
}) {
  return (
    <label className="token-pill">
      <span className="token-mark" aria-hidden>
        {token.symbol.slice(0, 1)}
      </span>
      <select
        aria-label={token.symbol}
        value={token.address}
        onChange={(event) => {
          const next = tokens.find((item) => item.address.toLowerCase() === event.target.value.toLowerCase());
          if (next) onChange(next);
        }}
      >
        {tokens.map((item) => (
          <option key={item.address} value={item.address}>
            {item.symbol}
          </option>
        ))}
        {!tokens.some((item) => item.address.toLowerCase() === token.address.toLowerCase()) ? (
          <option value={token.address}>{token.symbol}</option>
        ) : null}
      </select>
    </label>
  );
}

function Row({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <p className="flex justify-between gap-4">
      <span className="text-muted">{label}</span>
      <span className={warn ? "text-danger" : ""}>{value}</span>
    </p>
  );
}
