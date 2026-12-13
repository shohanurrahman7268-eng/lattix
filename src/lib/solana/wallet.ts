"use client";

import type { SolanaCluster } from "@/lib/solana/chains";
import { isSolanaAddress } from "@/lib/solana/chains";

export interface SolanaWallet {
  id: string;
  name: string;
  icon: string;
  connect: () => Promise<string>;
  disconnect: () => Promise<void>;
  sign: (bytes: Uint8Array, cluster: SolanaCluster) => Promise<Uint8Array>;
  onAccount: (handler: (address: string | null) => void) => () => void;
}

interface WalletAccount {
  address: string;
  publicKey: Uint8Array;
  chains: readonly string[];
}

interface StandardWallet {
  name: string;
  icon?: string;
  chains?: readonly string[];
  features: Record<string, unknown>;
  accounts?: readonly WalletAccount[];
}

interface InjectedProvider {
  isPhantom?: boolean;
  isSolflare?: boolean;
  connect: (opts?: { onlyIfTrusted?: boolean }) => Promise<{ publicKey?: { toString(): string } }>;
  disconnect?: () => Promise<void>;
  signTransaction: <T>(transaction: T) => Promise<T>;
  on?: (event: string, handler: (...args: unknown[]) => void) => void;
  removeListener?: (event: string, handler: (...args: unknown[]) => void) => void;
}

interface SignTransactionFeature {
  signTransaction: (
    ...inputs: { account: WalletAccount; transaction: Uint8Array; chain?: string }[]
  ) => Promise<{ signedTransaction: Uint8Array }[]>;
}

function chainName(cluster: SolanaCluster): string {
  return cluster === "devnet" ? "solana:devnet" : "solana:mainnet";
}

function accountOf(wallet: StandardWallet, address: string): WalletAccount | undefined {
  return wallet.accounts?.find((account) => account.address === address) ?? wallet.accounts?.[0];
}

function fromStandard(wallet: StandardWallet): SolanaWallet {
  let current: WalletAccount | undefined;
  return {
    id: `standard:${wallet.name}`,
    name: wallet.name || "Solana wallet",
    icon: typeof wallet.icon === "string" ? wallet.icon : "",
    async connect() {
      const feature = wallet.features["standard:connect"] as { connect: () => Promise<{ accounts: readonly WalletAccount[] }> } | undefined;
      if (!feature) throw new Error("This wallet cannot connect.");
      const result = await feature.connect();
      const account = result.accounts?.find((item) => item.chains?.some((chain) => chain.startsWith("solana:"))) ?? result.accounts?.[0];
      if (!account || !isSolanaAddress(account.address)) throw new Error("The wallet did not return an account.");
      current = account;
      return account.address;
    },
    async disconnect() {
      const feature = wallet.features["standard:disconnect"] as { disconnect: () => Promise<void> } | undefined;
      current = undefined;
      await feature?.disconnect();
    },
    async sign(bytes, cluster) {
      const feature = wallet.features["solana:signTransaction"] as SignTransactionFeature | undefined;
      const account = current ?? accountOf(wallet, "");
      if (!feature || !account) throw new Error("This wallet cannot sign.");
      const [signed] = await feature.signTransaction({ account, transaction: bytes, chain: chainName(cluster) });
      if (!signed?.signedTransaction) throw new Error("The wallet did not return a signature.");
      return signed.signedTransaction;
    },
    onAccount(handler) {
      const feature = wallet.features["standard:events"] as
        | { on: (event: "change", cb: (properties: { accounts: readonly WalletAccount[] }) => void) => () => void }
        | undefined;
      if (!feature?.on) return () => undefined;
      return feature.on("change", (properties) => {
        const next = properties.accounts?.[0];
        current = next;
        handler(next && isSolanaAddress(next.address) ? next.address : null);
      });
    },
  };
}

async function signInjected(provider: InjectedProvider, bytes: Uint8Array): Promise<Uint8Array> {
  const { Transaction, VersionedTransaction } = await import("@solana/web3.js");
  try {
    const versioned = VersionedTransaction.deserialize(bytes);
    const signed = await provider.signTransaction(versioned);
    return Uint8Array.from(signed.serialize());
  } catch (error) {
    const message = error instanceof Error ? error.message.toLowerCase() : "";
    if (message.includes("reject") || message.includes("denied") || message.includes("cancel")) throw error;
    try {
      VersionedTransaction.deserialize(bytes);
      throw error;
    } catch (inner) {
      if (inner === error) throw error;
    }
  }
  const legacy = Transaction.from(bytes);
  const signed = await provider.signTransaction(legacy);
  return Uint8Array.from(signed.serialize({ requireAllSignatures: false, verifySignatures: false }));
}

function fromInjected(id: string, name: string, provider: InjectedProvider): SolanaWallet {
  return {
    id,
    name,
    icon: "",
    async connect() {
      const result = await provider.connect();
      const address = result.publicKey?.toString() ?? "";
      if (!isSolanaAddress(address)) throw new Error("The wallet did not return an account.");
      return address;
    },
    async disconnect() {
      await provider.disconnect?.();
    },
    sign(bytes) {
      return signInjected(provider, bytes);
    },
    onAccount(handler) {
      const listener = (...args: unknown[]) => {
        const next = args[0] as { toString?: () => string } | null;
        const address = next?.toString?.() ?? "";
        handler(isSolanaAddress(address) ? address : null);
      };
      provider.on?.("accountChanged", listener);
      return () => provider.removeListener?.("accountChanged", listener);
    },
  };
}

function discoverStandard(): Promise<StandardWallet[]> {
  return new Promise((resolve) => {
    const found: StandardWallet[] = [];
    const onRegister = (event: Event) => {
      const register = (event as CustomEvent<(callback: (wallet: StandardWallet) => void) => void>).detail;
      if (typeof register !== "function") return;
      try {
        register((wallet) => {
          const solana = wallet.chains?.some((chain) => chain.startsWith("solana:"));
          const canSign = Boolean(wallet.features?.["solana:signTransaction"]);
          if (solana && canSign) found.push(wallet);
        });
      } catch {
        return;
      }
    };
    window.addEventListener("wallet-standard:register-wallet", onRegister);
    window.dispatchEvent(new Event("wallet-standard:app-ready"));
    window.setTimeout(() => {
      window.removeEventListener("wallet-standard:register-wallet", onRegister);
      resolve(found);
    }, 250);
  });
}

export async function discoverSolanaWallets(): Promise<SolanaWallet[]> {
  const wallets: SolanaWallet[] = [];
  const seen = new Set<string>();
  const standard = await discoverStandard();
  for (const wallet of standard) {
    const key = wallet.name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    wallets.push(fromStandard(wallet));
  }
  const root = window as Window & {
    solana?: InjectedProvider;
    solflare?: InjectedProvider;
    phantom?: { solana?: InjectedProvider };
  };
  const phantom = root.phantom?.solana ?? (root.solana?.isPhantom ? root.solana : undefined);
  const solflare = root.solflare ?? (root.solana?.isSolflare ? root.solana : undefined);
  if (phantom && !seen.has("phantom")) wallets.push(fromInjected("phantom", "Phantom", phantom));
  if (solflare && solflare !== phantom && !seen.has("solflare")) wallets.push(fromInjected("solflare", "Solflare", solflare));
  if (wallets.length === 0 && root.solana) wallets.push(fromInjected("injected", "Solana wallet", root.solana));
  return wallets;
}

export function walletError(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message : "";
  if (/reject|denied|cancel/i.test(message)) return "The wallet request was closed.";
  return message || fallback;
}
