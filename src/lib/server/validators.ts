import { z } from "zod";
import { CRYPTO_VERSION, MAX_CIPHERTEXT_CHARS } from "@/lib/crypto/params";
import { base64ToBytes } from "@/lib/bytes";
import { HttpError } from "@/lib/server/http";

const blob = (max: number) => z.string().min(8).max(max);

export const vaultSchema = z.object({
  kdfSalt: blob(128),
  kdfMemory: z.number().int().min(19456).max(1_048_576),
  kdfIterations: z.number().int().min(2).max(8),
  kdfParallelism: z.number().int().min(1).max(4),
  encryptedPrivateKeys: blob(40_000),
  kemPublicKey: blob(4_000),
  kemCiphertext: blob(4_000),
  x25519PublicKey: blob(128),
  ephPublicKey: blob(128),
  wrappedDek: blob(512),
  recoveryEnvelope: blob(40_000),
  recoveryVerifier: z.string().regex(/^[0-9a-f]{64}$/),
  dsaPublicKey: blob(6_000),
  cryptoVersion: z.literal(CRYPTO_VERSION),
});

export const signupSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(12, "Use at least 12 characters.").max(200),
  vault: vaultSchema,
});

export const loginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(200),
});

export const totpSchema = z.object({
  challengeToken: z.string().min(20).max(200),
  code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code."),
});

export const codeSchema = z.object({
  code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code."),
});

export const passwordSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().min(12, "Use at least 12 characters.").max(200),
  kdfSalt: blob(128),
  kdfMemory: z.number().int().min(19456).max(1_048_576),
  kdfIterations: z.number().int().min(2).max(8),
  kdfParallelism: z.number().int().min(1).max(4),
  encryptedPrivateKeys: blob(40_000),
});

export const recoverStartSchema = z.object({
  email: z.string().trim().email().max(254),
  recoveryKey: z.string().min(32).max(120),
});

export const recoverFinishSchema = z.object({
  recoveryToken: z.string().min(20).max(200),
  newPassword: z.string().min(12, "Use at least 12 characters.").max(200),
  kdfSalt: blob(128),
  kdfMemory: z.number().int().min(19456).max(1_048_576),
  kdfIterations: z.number().int().min(2).max(8),
  kdfParallelism: z.number().int().min(1).max(4),
  encryptedPrivateKeys: blob(40_000),
});

export const recoveryRotateSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  recoveryEnvelope: blob(40_000),
  recoveryVerifier: z.string().regex(/^[0-9a-f]{64}$/),
});

export const accountDeleteSchema = z.object({
  password: z.string().min(1).max(200),
});

export const tradeWriteSchema = z.object({
  id: z.string().uuid(),
  ciphertext: z.string().min(20).max(MAX_CIPHERTEXT_CHARS),
});

export const tradeBatchSchema = z.object({
  trades: z.array(tradeWriteSchema).min(1).max(200),
});

export function parseOr400<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message ?? "Invalid input.");
  }
  return parsed.data;
}

export function assertEnvelope(ciphertext: string): void {
  try {
    const bytes = base64ToBytes(ciphertext);
    if (bytes.length < 29 || bytes[0] !== 1) throw new Error("bad");
  } catch {
    throw new HttpError(400, "Ciphertext is not a sealed Lattix record.");
  }
}
