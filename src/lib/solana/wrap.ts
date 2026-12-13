import {
  NATIVE_MINT,
  createAssociatedTokenAccountInstruction,
  createCloseAccountInstruction,
  createSyncNativeInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { PublicKey, SystemProgram, Transaction, type TransactionInstruction } from "@solana/web3.js";

export const WSOL_MINT = NATIVE_MINT.toBase58();

const MAX_LAMPORTS = BigInt(Number.MAX_SAFE_INTEGER);

export interface DevnetPlan {
  kind: "wrap" | "unwrap";
  amountIn: string;
  amountOut: string;
  minAmountOut: string;
  priceImpactPct: 0;
  route: string;
}

export function wsolAta(owner: string): string {
  return getAssociatedTokenAddressSync(NATIVE_MINT, new PublicKey(owner), true).toBase58();
}

export function planDevnetSwap(input: { sellNative: boolean; buyNative: boolean; amount: bigint }): DevnetPlan {
  const wrap = input.sellNative && !input.buyNative;
  const unwrap = !input.sellNative && input.buyNative;
  if (!wrap && !unwrap) throw new Error("On Devnet, swap SOL and WSOL.");
  if (input.amount <= 0n) throw new Error("Amount is too small.");
  if (input.amount > MAX_LAMPORTS) throw new Error("Amount is too large.");
  return {
    kind: wrap ? "wrap" : "unwrap",
    amountIn: input.amount.toString(),
    amountOut: input.amount.toString(),
    minAmountOut: input.amount.toString(),
    priceImpactPct: 0,
    route: wrap ? "SOL → WSOL" : "WSOL → SOL",
  };
}

function asLamports(amount: bigint): number {
  if (amount <= 0n || amount > MAX_LAMPORTS) throw new Error("Amount is too large.");
  return Number(amount);
}

export function wrapInstructions(owner: string, lamports: bigint, createAta: boolean): TransactionInstruction[] {
  const ownerKey = new PublicKey(owner);
  const ata = getAssociatedTokenAddressSync(NATIVE_MINT, ownerKey, true);
  const instructions: TransactionInstruction[] = [];
  if (createAta) instructions.push(createAssociatedTokenAccountInstruction(ownerKey, ata, ownerKey, NATIVE_MINT));
  instructions.push(SystemProgram.transfer({ fromPubkey: ownerKey, toPubkey: ata, lamports: asLamports(lamports) }));
  instructions.push(createSyncNativeInstruction(ata));
  return instructions;
}

export function unwrapInstructions(owner: string, lamports: bigint, wsolBalance: bigint, ataExists: boolean): TransactionInstruction[] {
  if (!ataExists || wsolBalance <= 0n) throw new Error("This wallet has no wrapped SOL on Devnet.");
  if (lamports <= 0n || lamports > wsolBalance) throw new Error("Amount is larger than the wrapped SOL balance.");
  const ownerKey = new PublicKey(owner);
  const ata = getAssociatedTokenAddressSync(NATIVE_MINT, ownerKey, true);
  if (lamports === wsolBalance) return [createCloseAccountInstruction(ata, ownerKey, ownerKey)];
  const remainder = wsolBalance - lamports;
  return [
    createCloseAccountInstruction(ata, ownerKey, ownerKey),
    createAssociatedTokenAccountInstruction(ownerKey, ata, ownerKey, NATIVE_MINT),
    SystemProgram.transfer({ fromPubkey: ownerKey, toPubkey: ata, lamports: asLamports(remainder) }),
    createSyncNativeInstruction(ata),
  ];
}

export function compileTransaction(feePayer: string, blockhash: string, instructions: TransactionInstruction[]): Uint8Array {
  const tx = new Transaction();
  tx.feePayer = new PublicKey(feePayer);
  tx.recentBlockhash = blockhash;
  tx.add(...instructions);
  return Uint8Array.from(tx.serialize({ requireAllSignatures: false, verifySignatures: false }));
}
