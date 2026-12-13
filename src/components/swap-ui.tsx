"use client";

import { chainById } from "@/lib/evm/chains";
import type { EvmToken } from "@/lib/evm/tokens";
import type { DiscoveredWallet, Eip1193Provider } from "@/lib/evm/wallet";
import { useI18n } from "@/lib/i18n";
import { formatUnits, shortAddress } from "@/lib/swap/math";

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

export function Row({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <p className="flex justify-between gap-4">
      <span className="text-muted">{label}</span>
      <span className={warn ? "text-danger" : ""}>{value}</span>
    </p>
  );
}
