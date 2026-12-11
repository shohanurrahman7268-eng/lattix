"use client";

import { chainById, type EvmChain } from "@/lib/evm/chains";
import {
  decodeAbiString,
  decodeUint,
  encodeAllowanceCall,
  encodeBalanceCall,
  encodeDecimalsCall,
  encodeSymbolCall,
  isAddress,
} from "@/lib/evm/abi";

export interface Eip1193Provider {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
  on?: (event: string, listener: (...args: unknown[]) => void) => void;
  removeListener?: (event: string, listener: (...args: unknown[]) => void) => void;
}

export interface DiscoveredWallet {
  uuid: string;
  name: string;
  icon: string;
  provider: Eip1193Provider;
}

interface AnnounceDetail {
  info?: { uuid?: string; name?: string; icon?: string };
  provider?: Eip1193Provider;
}

export function discoverWallets(): Promise<DiscoveredWallet[]> {
  return new Promise((resolve) => {
    const found = new Map<string, DiscoveredWallet>();
    const onAnnounce = (event: Event) => {
      const detail = (event as CustomEvent<AnnounceDetail>).detail;
      if (!detail?.provider || !detail.info?.uuid) return;
      found.set(detail.info.uuid, {
        uuid: detail.info.uuid,
        name: detail.info.name || "Wallet",
        icon: detail.info.icon || "",
        provider: detail.provider,
      });
    };
    window.addEventListener("eip6963:announceProvider", onAnnounce);
    window.dispatchEvent(new Event("eip6963:requestProvider"));
    window.setTimeout(() => {
      window.removeEventListener("eip6963:announceProvider", onAnnounce);
      const injected = (window as Window & { ethereum?: Eip1193Provider }).ethereum;
      if (found.size === 0 && injected) {
        found.set("injected", { uuid: "injected", name: "Injected wallet", icon: "", provider: injected });
      }
      resolve([...found.values()]);
    }, 200);
  });
}

export async function connectWallet(provider: Eip1193Provider): Promise<string> {
  const accounts = (await provider.request({ method: "eth_requestAccounts" })) as string[];
  const account = accounts?.[0];
  if (!account || !isAddress(account)) throw new Error("The wallet did not return an account.");
  return account;
}

export async function readChainId(provider: Eip1193Provider): Promise<number> {
  const hex = (await provider.request({ method: "eth_chainId" })) as string;
  return Number.parseInt(hex, 16);
}

export async function switchChain(provider: Eip1193Provider, chain: EvmChain): Promise<void> {
  const chainId = `0x${chain.id.toString(16)}`;
  try {
    await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId }] });
  } catch (error) {
    const code = (error as { code?: number }).code;
    if (code !== 4902) throw error;
    await provider.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId,
          chainName: chain.name,
          nativeCurrency: { name: chain.nativeSymbol, symbol: chain.nativeSymbol, decimals: 18 },
          rpcUrls: chain.rpcUrls,
          blockExplorerUrls: [chain.explorer],
        },
      ],
    });
  }
}

export async function nativeBalance(provider: Eip1193Provider, account: string): Promise<bigint> {
  const hex = (await provider.request({ method: "eth_getBalance", params: [account, "latest"] })) as string;
  return decodeUint(hex);
}

export async function tokenBalance(provider: Eip1193Provider, token: string, account: string): Promise<bigint> {
  const hex = (await provider.request({
    method: "eth_call",
    params: [{ to: token, data: encodeBalanceCall(account) }, "latest"],
  })) as string;
  return decodeUint(hex);
}

export async function tokenAllowance(
  provider: Eip1193Provider,
  token: string,
  owner: string,
  spender: string,
): Promise<bigint> {
  const hex = (await provider.request({
    method: "eth_call",
    params: [{ to: token, data: encodeAllowanceCall(owner, spender) }, "latest"],
  })) as string;
  return decodeUint(hex);
}

export async function readTokenMeta(
  provider: Eip1193Provider,
  token: string,
): Promise<{ symbol: string; decimals: number }> {
  const [symbolHex, decimalsHex] = await Promise.all([
    provider.request({ method: "eth_call", params: [{ to: token, data: encodeSymbolCall() }, "latest"] }) as Promise<string>,
    provider.request({ method: "eth_call", params: [{ to: token, data: encodeDecimalsCall() }, "latest"] }) as Promise<string>,
  ]);
  const decimals = Number(decodeUint(decimalsHex));
  return {
    symbol: decodeAbiString(symbolHex) || "ERC20",
    decimals: Number.isInteger(decimals) && decimals >= 0 && decimals <= 36 ? decimals : 18,
  };
}

export async function sendTransaction(
  provider: Eip1193Provider,
  tx: { from: string; to: string; data?: string; value?: string; gas?: string },
): Promise<string> {
  const hash = (await provider.request({
    method: "eth_sendTransaction",
    params: [
      {
        from: tx.from,
        to: tx.to,
        data: tx.data,
        value: tx.value && tx.value !== "0" ? `0x${BigInt(tx.value).toString(16)}` : undefined,
        gas: tx.gas && tx.gas !== "0" ? `0x${BigInt(tx.gas).toString(16)}` : undefined,
      },
    ],
  })) as string;
  if (!hash?.startsWith("0x")) throw new Error("The wallet did not return a transaction hash.");
  return hash;
}

export async function waitForReceipt(
  provider: Eip1193Provider,
  hash: string,
): Promise<{ status: string; transactionHash: string }> {
  const started = Date.now();
  while (Date.now() - started < 180_000) {
    const receipt = (await provider.request({ method: "eth_getTransactionReceipt", params: [hash] })) as {
      status?: string;
      transactionHash?: string;
    } | null;
    if (receipt?.status) return { status: receipt.status, transactionHash: receipt.transactionHash || hash };
    await new Promise((resolve) => setTimeout(resolve, 2_000));
  }
  throw new Error("Timed out waiting for the transaction.");
}

export function activeChain(chainId: number | null): EvmChain | undefined {
  return chainId == null ? undefined : chainById(chainId);
}
