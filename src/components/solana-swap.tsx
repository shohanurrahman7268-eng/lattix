"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Row } from "@/components/swap-ui";
import { useJournal } from "@/lib/client/journal";
import { useSession } from "@/lib/client/session";
import { formatPrice, formatSignedPct, pnlClass } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { MarketCoin, MarketPayload, SolanaAsset } from "@/lib/market/types";
import { solanaExplorerUrls, type SolanaCluster } from "@/lib/solana/chains";
import { sendSolanaTransaction, solanaRpc, waitForSolanaSignature } from "@/lib/solana/client";
import { decodeBase64 } from "@/lib/solana/base64";
import { solanaJournalTrade } from "@/lib/solana/journal";
import type { JupiterQuote } from "@/lib/solana/quote";
import { tokenUsd } from "@/lib/solana/quote";
import { parseAccountExists, parseBlockhash, parseLamports, parseSplBalance } from "@/lib/solana/rpc";
import { findSolanaToken, tokensForCluster, type SolanaToken } from "@/lib/solana/tokens";
import { discoverSolanaWallets, walletError, type SolanaWallet } from "@/lib/solana/wallet";
import { compileTransaction, planDevnetSwap, unwrapInstructions, wrapInstructions, wsolAta, type DevnetPlan } from "@/lib/solana/wrap";
import { formatUnits, impactLevel, parseUnits, shortAddress } from "@/lib/swap/math";

export function SolanaSwap({ cluster }: { cluster: SolanaCluster }) {
  const { copy } = useI18n();
  const params = useSearchParams();
  const { status } = useSession();
  const { save } = useJournal();
  const [wallets, setWallets] = useState<SolanaWallet[]>([]);
  const [wallet, setWallet] = useState<SolanaWallet | null>(null);
  const [account, setAccount] = useState<string | null>(null);
  const [sell, setSell] = useState<SolanaToken>(tokensForCluster(cluster)[0]!);
  const [buy, setBuy] = useState<SolanaToken>(tokensForCluster(cluster)[1] ?? tokensForCluster(cluster)[0]!);
  const [custom, setCustom] = useState("");
  const [customToken, setCustomToken] = useState<SolanaToken | null>(null);
  const [amount, setAmount] = useState("");
  const [slippage, setSlippage] = useState("0.5");
  const [customSlippage, setCustomSlippage] = useState("");
  const [quote, setQuote] = useState<JupiterQuote | null>(null);
  const [quoteError, setQuoteError] = useState("");
  const [quoting, setQuoting] = useState(false);
  const [balances, setBalances] = useState<Record<string, bigint>>({});
  const [marks, setMarks] = useState<Record<string, MarketCoin>>({});
  const [priceNote, setPriceNote] = useState("");
  const [phase, setPhase] = useState<"idle" | "signing" | "confirmed" | "failed">("idle");
  const [txSignature, setTxSignature] = useState("");
  const [statusText, setStatusText] = useState("");
  const [ackImpact, setAckImpact] = useState(false);
  const [loggedId, setLoggedId] = useState<string | null>(null);
  const [logging, setLogging] = useState(false);
  const [balanceTick, setBalanceTick] = useState(0);
  const [filled, setFilled] = useState<{ amountIn: bigint; amountOut: bigint; route: string; inUsd: number | null } | null>(null);

  const listed = tokensForCluster(cluster);
  const tokens = customToken && !listed.some((token) => token.id === customToken.id) ? [...listed, customToken] : listed;
  const wantedBuy = params.get("buy");

  useEffect(() => {
    void discoverSolanaWallets().then(setWallets);
  }, []);

  useEffect(() => {
    const list = tokensForCluster(cluster);
    const nextSell = list[0]!;
    const nextBuy = (wantedBuy && findSolanaToken(cluster, wantedBuy)) || list[1] || nextSell;
    setSell(nextSell);
    setBuy(nextBuy.id === nextSell.id ? list[1] ?? nextSell : nextBuy);
    setCustomToken(null);
    setQuote(null);
    setQuoteError("");
    setTxSignature("");
    setFilled(null);
    setLoggedId(null);
    setPhase("idle");
    setStatusText("");
  }, [cluster, wantedBuy]);

  useEffect(() => {
    let cancel = false;
    void fetch("/api/market/solana")
      .then((response) => response.json() as Promise<MarketPayload<{ coins: MarketCoin[] }>>)
      .then((body) => {
        if (cancel) return;
        if (!body.available || !body.data) {
          setPriceNote(body.reason === "missing_key" ? copy.market.missing : copy.market.unavailable);
          setMarks({});
          return;
        }
        const next: Record<string, MarketCoin> = {};
        for (const coin of body.data.coins) next[coin.id] = coin;
        setMarks(next);
        setPriceNote("");
      })
      .catch(() => {
        if (!cancel) setPriceNote(copy.market.unavailable);
      });
    return () => {
      cancel = true;
    };
  }, [copy.market.missing, copy.market.unavailable]);

  useEffect(() => {
    if (!wallet) return;
    return wallet.onAccount((next) => setAccount(next));
  }, [wallet]);

  useEffect(() => {
    if (!account) {
      setBalances({});
      return;
    }
    let cancel = false;
    const owner = account;
    void (async () => {
      const next: Record<string, bigint> = {};
      try {
        next.native = parseLamports(await solanaRpc(cluster, "getBalance", [owner, { commitment: "confirmed" }]));
      } catch {
        next.native = 0n;
      }
      const mints = [...new Set([sell, buy].filter((token) => !token.native).map((token) => token.mint))];
      for (const mint of mints) {
        let amountHeld = 0n;
        try {
          amountHeld = parseSplBalance(
            await solanaRpc(cluster, "getTokenAccountsByOwner", [owner, { mint }, { encoding: "jsonParsed", commitment: "confirmed" }]),
          );
        } catch {
          amountHeld = 0n;
        }
        for (const token of [sell, buy]) {
          if (!token.native && token.mint === mint) next[token.id] = amountHeld;
        }
      }
      if (!cancel) setBalances(next);
    })();
    return () => {
      cancel = true;
    };
  }, [account, balanceTick, buy, cluster, sell]);

  const slippageBps = useMemo(() => {
    const raw = slippage === "custom" ? Number(customSlippage) : Number(slippage);
    if (!Number.isFinite(raw)) return null;
    return Math.round(raw * 100);
  }, [customSlippage, slippage]);

  const amountIn = parseUnits(amount, sell.decimals);
  const devnetPlan = useMemo(() => {
    if (cluster !== "devnet" || !amountIn || amountIn === 0n || sell.id === buy.id) return null;
    try {
      return planDevnetSwap({ sellNative: Boolean(sell.native), buyNative: Boolean(buy.native), amount: amountIn });
    } catch {
      return null;
    }
  }, [amountIn, buy.id, buy.native, cluster, sell.id, sell.native]);

  useEffect(() => {
    if (cluster !== "mainnet") {
      setQuote(null);
      setQuoting(false);
      return;
    }
    if (!amountIn || amountIn === 0n || !slippageBps || sell.mint === buy.mint) {
      setQuote(null);
      setQuoting(false);
      setQuoteError(sell.mint === buy.mint && amount ? copy.swap.sameToken : "");
      return;
    }
    let cancel = false;
    const timer = window.setTimeout(() => {
      setQuoting(true);
      setQuoteError("");
      void fetch("/api/solana/quote", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          inputMint: sell.mint,
          outputMint: buy.mint,
          amount: amountIn.toString(),
          slippageBps,
        }),
      })
        .then((response) => response.json() as Promise<{ available: boolean; quote?: JupiterQuote; error?: string }>)
        .then((body) => {
          if (cancel) return;
          if (!body.available || !body.quote) {
            setQuote(null);
            setQuoteError(body.error || copy.swap.quoteFailed);
            return;
          }
          setQuote(body.quote);
        })
        .catch(() => {
          if (!cancel) setQuoteError(copy.swap.quoteFailed);
        })
        .finally(() => {
          if (!cancel) setQuoting(false);
        });
    }, 400);
    return () => {
      cancel = true;
      window.clearTimeout(timer);
    };
  }, [amount, amountIn, buy.mint, cluster, copy.swap.quoteFailed, copy.swap.sameToken, sell.mint, slippageBps]);

  const impact = cluster === "devnet" ? 0 : quote?.priceImpactPct ?? null;
  const level = impactLevel(impact);
  const sellMark = sell.coinId ? marks[sell.coinId] : undefined;
  const buyMark = buy.coinId ? marks[buy.coinId] : undefined;
  const inUsd = amountIn ? tokenUsd(amountIn, sell.decimals, sellMark?.price) : null;
  const outAmount = cluster === "devnet" ? devnetPlan?.amountOut : quote?.outAmount;
  const outUsd = outAmount ? tokenUsd(BigInt(outAmount), buy.decimals, buyMark?.price) : quote?.swapUsdValue ?? null;
  const expected = outAmount ? formatUnits(BigInt(outAmount), buy.decimals, 6) : "0.0";
  const links = solanaExplorerUrls(cluster, txSignature);

  async function connect(next: SolanaWallet) {
    const address = await next.connect();
    setWallet(next);
    setAccount(address);
    setStatusText("");
  }

  async function addCustom() {
    const mint = custom.trim();
    const known = listed.find((token) => token.mint === mint);
    if (known) {
      setBuy(known);
      setCustom("");
      return;
    }
    setStatusText(copy.swap.mintLookup);
    const response = await fetch(`/api/solana/token?mint=${encodeURIComponent(mint)}`);
    const body = (await response.json()) as { decimals?: number; coin?: SolanaAsset | null; coingecko?: string; error?: string };
    if (!response.ok || body.error || typeof body.decimals !== "number") {
      setStatusText(body.error || copy.swap.badMint);
      return;
    }
    const token: SolanaToken = {
      id: mint,
      mint,
      symbol: (body.coin?.symbol || mint.slice(0, 4)).toUpperCase().slice(0, 12),
      name: body.coin?.name || "Solana token",
      decimals: body.decimals,
      coinId: body.coin?.id ?? null,
    };
    if (body.coin?.price != null && token.coinId) {
      setMarks((current) => ({
        ...current,
        [token.coinId!]: {
          id: token.coinId!,
          symbol: token.symbol,
          name: token.name,
          image: body.coin?.image || "",
          price: body.coin!.price!,
          change24h: body.coin?.change24h ?? null,
          change7d: null,
          marketCap: body.coin?.marketCap ?? null,
          volume: body.coin?.volume ?? null,
          sparkline: [],
        },
      }));
    }
    setCustomToken(token);
    setBuy(token);
    setCustom("");
    setStatusText(body.coingecko === "unknown" ? copy.swap.mintUnknown : "");
  }

  async function onSwap() {
    if (!wallet || !account || !amountIn) return;
    if (cluster === "mainnet" && (!quote || quote.inAmount !== amountIn.toString() || level === "high" && !ackImpact)) return;
    if (cluster === "devnet" && (!devnetPlan || devnetPlan.amountIn !== amountIn.toString())) return;
    setPhase("signing");
    setTxSignature("");
    setLoggedId(null);
    setFilled(null);
    setStatusText(copy.swap.signing);
    try {
      let bytes: Uint8Array;
      let route = "Jupiter";
      let amountOut = 0n;
      if (cluster === "devnet") {
        const plan = devnetPlan as DevnetPlan;
        const block = parseBlockhash(await solanaRpc(cluster, "getLatestBlockhash", [{ commitment: "confirmed" }]));
        const ata = wsolAta(account);
        const exists = parseAccountExists(await solanaRpc(cluster, "getAccountInfo", [ata, { encoding: "base64", commitment: "confirmed" }]));
        const wsolBalance = sell.native ? 0n : balances[sell.id] ?? 0n;
        const instructions =
          plan.kind === "wrap"
            ? wrapInstructions(account, amountIn, !exists)
            : unwrapInstructions(account, amountIn, wsolBalance, exists);
        bytes = compileTransaction(account, block.blockhash, instructions);
        route = plan.route;
        amountOut = BigInt(plan.amountOut);
      } else {
        const built = await fetch("/api/solana/swap", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ quoteResponse: quote!.quoteResponse, userPublicKey: account }),
        }).then((response) => response.json() as Promise<{ available: boolean; swap?: { transaction: string }; error?: string }>);
        if (!built.available || !built.swap?.transaction) throw new Error(built.error || copy.swap.quoteFailed);
        bytes = decodeBase64(built.swap.transaction);
        route = quote!.route.join(" → ") || "Jupiter";
        amountOut = BigInt(quote!.outAmount);
      }
      const signed = await wallet.sign(bytes, cluster);
      const signature = await sendSolanaTransaction(cluster, signed);
      await waitForSolanaSignature(cluster, signature);
      setTxSignature(signature);
      setFilled({ amountIn, amountOut, route, inUsd: cluster === "mainnet" ? inUsd : null });
      setPhase("confirmed");
      setStatusText(copy.swap.confirmed);
      setBalanceTick((value) => value + 1);
    } catch (error) {
      setPhase("failed");
      setStatusText(walletError(error, copy.swap.failed));
    }
  }

  async function logTrade() {
    if (!filled || status !== "unlocked" || phase !== "confirmed") return;
    setLogging(true);
    try {
      const trade = solanaJournalTrade({
        cluster,
        sellSymbol: sell.symbol,
        buySymbol: buy.symbol,
        amountIn: filled.amountIn,
        amountOut: filled.amountOut,
        sellDecimals: sell.decimals,
        buyDecimals: buy.decimals,
        txSignature,
        routeLabel: filled.route,
        buyCoinId: cluster === "mainnet" ? buy.coinId : null,
        amountInUsd: filled.inUsd,
      });
      await save(trade);
      setLoggedId(trade.id);
      setStatusText(cluster === "devnet" ? copy.swap.loggedSolanaDevnet : copy.swap.loggedSolana);
    } catch (error) {
      setStatusText(error instanceof Error ? error.message : copy.swap.failed);
    } finally {
      setLogging(false);
    }
  }

  const minimum = cluster === "devnet" ? devnetPlan?.minAmountOut : quote?.otherAmountThreshold;
  const route = cluster === "devnet" ? devnetPlan?.route : quote?.route.join(" → ") || "";
  const ready = cluster === "devnet" ? Boolean(devnetPlan && amountIn && devnetPlan.amountIn === amountIn.toString()) : Boolean(quote && amountIn && quote.inAmount === amountIn.toString());

  return (
    <>
      {cluster === "devnet" ? (
        <div className="solana-banner space-y-2">
          <p className="text-lg font-bold">{copy.swap.solanaDevnetBannerTitle}</p>
          <p>{copy.swap.solanaDevnetBanner}</p>
          <p className="flex flex-wrap gap-x-4 gap-y-1">
            <a className="font-semibold underline" href="https://faucet.solana.com" target="_blank" rel="noreferrer">
              {copy.swap.solanaFaucet}
            </a>
          </p>
        </div>
      ) : null}
      <SolanaPrices marks={marks} tokens={listed} note={priceNote} />
      <SolanaWalletBar
        wallets={wallets}
        account={account}
        native={balances.native}
        onConnect={(item) => void connect(item).catch((error: unknown) => setStatusText(walletError(error, copy.swap.failed)))}
        onDisconnect={() => {
          void wallet?.disconnect();
          setWallet(null);
          setAccount(null);
        }}
        onRefresh={() => void discoverSolanaWallets().then(setWallets)}
      />
      <section className="swap-card space-y-0" data-solana={cluster}>
        <div className="swap-leg">
          <div className="flex items-center justify-between gap-3 text-base text-muted">
            <span>{copy.swap.sell}</span>
            <span>{tokenBalance(balances, sell)}</span>
          </div>
          <div className="swap-row mt-2 flex items-center justify-between gap-3">
            <input className="amount-input" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.0" aria-label={copy.swap.amount} />
            <SolanaPill token={sell} tokens={tokens} onChange={setSell} />
          </div>
        </div>
        <button
          type="button"
          className="flip-btn"
          aria-label="Flip tokens"
          onClick={() => {
            setSell(buy);
            setBuy(sell);
            setQuote(null);
          }}
        >
          ↕
        </button>
        <div className="swap-leg">
          <div className="flex items-center justify-between gap-3 text-base text-muted">
            <span>{copy.swap.buy}</span>
            <span>{tokenBalance(balances, buy)}</span>
          </div>
          <div className="swap-row mt-2 flex items-center justify-between gap-3">
            <p className="amount-readout">{quoting ? "…" : expected}</p>
            <SolanaPill token={buy} tokens={tokens} onChange={setBuy} />
          </div>
        </div>
        {cluster === "mainnet" ? (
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
        ) : (
          <p className="mt-3 text-base text-muted">{copy.swap.solanaWrapHint}</p>
        )}
        {cluster === "mainnet" ? (
          <div className="mt-3 flex flex-wrap gap-2">
            <input className="pill-input min-w-0 flex-1" placeholder={copy.swap.customMint} value={custom} onChange={(event) => setCustom(event.target.value)} />
            <button type="button" className="btn btn-ghost" onClick={() => void addCustom()}>
              {copy.swap.addMint}
            </button>
          </div>
        ) : null}
        {ready ? (
          <div className="mt-4 space-y-2 border-t border-line pt-4 text-base">
            <Row label={copy.swap.minimum} value={minimum ? `${formatUnits(BigInt(minimum), buy.decimals)} ${buy.symbol}` : "—"} />
            <Row label={copy.swap.impact} value={impact == null ? "—" : `${impact.toFixed(2)}%`} warn={level !== "ok"} />
            <Row label={copy.swap.route} value={route || "—"} />
            <Row label={copy.swap.coingeckoValue} value={usdRow(inUsd, outUsd)} />
          </div>
        ) : null}
        {level === "high" ? (
          <label className="mt-3 flex items-start gap-2 text-base">
            <input type="checkbox" className="mt-1" checked={ackImpact} onChange={(event) => setAckImpact(event.target.checked)} />
            {copy.swap.impactAck}
          </label>
        ) : null}
        {quoting ? <p className="mt-3 text-base text-muted">{copy.swap.quoting}</p> : null}
        {quoteError ? <p className="alert mt-3">{quoteError}</p> : null}
        <button
          type="button"
          className="btn btn-primary btn-block mt-4"
          disabled={!account || !ready || phase === "signing" || (level === "high" && !ackImpact)}
          onClick={() => void onSwap()}
        >
          {phase === "signing" ? copy.swap.signing : copy.swap.swap}
        </button>
      </section>
      {statusText ? <p className={phase === "failed" ? "alert" : "ok-banner"}>{statusText}</p> : null}
      {links ? (
        <p className="flex flex-wrap gap-4">
          <a className="text-base font-semibold text-mint" href={links.solscan} target="_blank" rel="noreferrer">
            {copy.swap.solscan}
          </a>
          <a className="text-base font-semibold text-mint" href={links.explorer} target="_blank" rel="noreferrer">
            {copy.swap.solanaExplorer}
          </a>
        </p>
      ) : null}
      {phase === "confirmed" && links ? (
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
      <p className="text-base leading-7 text-muted">{cluster === "devnet" ? copy.swap.solanaDevnetNotice : copy.swap.solanaNotice}</p>
    </>
  );
}

function usdRow(input: number | null, output: number | null): string {
  if (input == null && output == null) return "—";
  const left = input == null ? "—" : `$${formatPrice(input)}`;
  const right = output == null ? "—" : `$${formatPrice(output)}`;
  return `${left} → ${right}`;
}

function tokenBalance(balances: Record<string, bigint>, token: SolanaToken): string {
  const balance = token.native ? balances.native : balances[token.id];
  if (balance == null) return "";
  return formatUnits(balance, token.decimals, 4);
}

function SolanaPrices({ marks, tokens, note }: { marks: Record<string, MarketCoin>; tokens: SolanaToken[]; note: string }) {
  const shown = tokens.filter((token, index) => token.coinId && tokens.findIndex((item) => item.coinId === token.coinId) === index);
  const priced = shown.filter((token) => token.coinId && marks[token.coinId]);
  if (priced.length === 0) return note ? <p className="text-base text-muted">{note}</p> : null;
  return (
    <div className="flex gap-2 overflow-x-auto pb-1">
      {priced.map((token) => {
        const mark = marks[token.coinId!]!;
        return (
          <span key={token.coinId} className="shrink-0 rounded-full border border-line bg-panel px-3 py-2 text-base">
            {token.symbol} ${formatPrice(mark.price)}{" "}
            <span className={pnlClass(mark.change24h)}>{mark.change24h == null ? "" : formatSignedPct(mark.change24h)}</span>
          </span>
        );
      })}
    </div>
  );
}

function SolanaWalletBar({
  wallets,
  account,
  native,
  onConnect,
  onDisconnect,
  onRefresh,
}: {
  wallets: SolanaWallet[];
  account: string | null;
  native?: bigint;
  onConnect: (wallet: SolanaWallet) => void;
  onDisconnect: () => void;
  onRefresh: () => void;
}) {
  const { copy } = useI18n();
  if (!account) {
    return (
      <section className="card space-y-3">
        <p className="text-base text-muted">{wallets.length ? copy.swap.pickSolanaWallet : copy.swap.noSolanaWallet}</p>
        <div className="flex flex-wrap gap-2">
          {wallets.map((item) => (
            <button key={item.id} type="button" className="btn btn-primary" onClick={() => onConnect(item)}>
              {item.icon.startsWith("data:") ? <img src={item.icon} alt="" width={18} height={18} className="h-5 w-5 rounded-full" /> : null}
              {item.name}
            </button>
          ))}
          {wallets.length === 0 ? (
            <>
              <a className="btn btn-primary" href="https://phantom.com/download" target="_blank" rel="noreferrer">
                {copy.swap.installPhantom}
              </a>
              <a className="btn btn-ghost" href="https://solflare.com/download" target="_blank" rel="noreferrer">
                {copy.swap.installSolflare}
              </a>
              <button type="button" className="btn btn-ghost" onClick={onRefresh}>
                {copy.swap.checkWallets}
              </button>
            </>
          ) : null}
        </div>
      </section>
    );
  }
  return (
    <section className="card flex flex-wrap items-center justify-between gap-3">
      <div>
        <p className="text-lg font-bold">{shortAddress(account)}</p>
        <p className="text-base text-muted">{native == null ? "" : `${formatUnits(native, 9, 4)} SOL`}</p>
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

function SolanaPill({ token, tokens, onChange }: { token: SolanaToken; tokens: SolanaToken[]; onChange: (token: SolanaToken) => void }) {
  return (
    <label className="token-pill">
      <span className="token-mark" aria-hidden>
        {token.symbol.slice(0, 1)}
      </span>
      <select
        aria-label={token.symbol}
        value={token.id}
        onChange={(event) => {
          const next = tokens.find((item) => item.id === event.target.value);
          if (next) onChange(next);
        }}
      >
        {tokens.map((item) => (
          <option key={item.id} value={item.id}>
            {item.symbol}
          </option>
        ))}
      </select>
    </label>
  );
}
