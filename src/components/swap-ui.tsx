"use client";

import { useEffect, useState } from "react";
import { DarkMenu } from "@/components/dark-menu";
import { chainById } from "@/lib/evm/chains";
import type { EvmToken } from "@/lib/evm/tokens";
import type { DiscoveredWallet, Eip1193Provider } from "@/lib/evm/wallet";
import { useI18n } from "@/lib/i18n";
import type { MarketPayload, TickerCoin } from "@/lib/market/types";
import { formatUnits, shortAddress } from "@/lib/swap/math";

let symbolImages: Record<string, string> | null = null;
let symbolImagesLoad: Promise<void> | null = null;

function useSymbolImages(): Record<string, string> {
  const [images, setImages] = useState<Record<string, string>>(symbolImages ?? {});
  useEffect(() => {
    if (symbolImages) {
      setImages(symbolImages);
      return;
    }
    if (!symbolImagesLoad) {
      symbolImagesLoad = fetch("/api/market/ticker")
        .then((response) => response.json() as Promise<MarketPayload<{ coins: TickerCoin[] }>>)
        .then((body) => {
          const next: Record<string, string> = {};
          for (const coin of body.data?.coins ?? []) {
            if (coin.image) next[coin.symbol.toLowerCase()] = coin.image;
          }
          symbolImages = next;
        })
        .catch(() => {
          symbolImages = {};
        });
    }
    void symbolImagesLoad.then(() => setImages(symbolImages ?? {}));
  }, []);
  return images;
}

export interface ConnectedWallet {
  wallets: DiscoveredWallet[];
  provider: Eip1193Provider | null;
  account: string | null;
  chainId: number | null;
  onConnect: (wallet: DiscoveredWallet) => Promise<void>;
  onDisconnect: () => void;
  onChainId: (chainId: number) => void;
}

export function balanceOf(balances: Record<string, bigint>, token: EvmToken): bigint | undefined {
  if (token.native) return balances.native;
  return balances[token.address.toLowerCase()];
}

export function balanceLabel(balance: bigint | undefined, token: EvmToken): string {
  if (balance == null) return "";
  return formatUnits(balance, token.decimals, 4);
}

export function WalletBar({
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
  const chain = chainId == null ? undefined : chainById(chainId);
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

export function TokenPill({
  token,
  tokens,
  onChange,
}: {
  token: EvmToken;
  tokens: EvmToken[];
  onChange: (token: EvmToken) => void;
}) {
  const images = useSymbolImages();
  const items = tokens.map((item) => ({
    id: item.address.toLowerCase(),
    symbol: item.symbol,
    name: item.name,
    image: images[item.symbol.toLowerCase()],
  }));
  if (!items.some((item) => item.id === token.address.toLowerCase())) {
    items.push({
      id: token.address.toLowerCase(),
      symbol: token.symbol,
      name: token.name,
      image: images[token.symbol.toLowerCase()],
    });
  }
  return (
    <DarkMenu
      label={token.symbol}
      value={token.address.toLowerCase()}
      items={items}
      onChange={(id) => {
        const next = tokens.find((item) => item.address.toLowerCase() === id) ?? (token.address.toLowerCase() === id ? token : undefined);
        if (next) onChange(next);
      }}
    />
  );
}

export function Row({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <p className="flex justify-between gap-4">
      <span className="text-muted">{label}</span>
      <span className={warn ? "text-danger" : ""}>{value}</span>
    </p>
  );
}
