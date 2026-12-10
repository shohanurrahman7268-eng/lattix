import { gcm } from "@noble/ciphers/aes.js";
import { base64ToBytes, bytesToBase64, randomBytes, utf8, fromUtf8 } from "@/lib/bytes";

let cached: Uint8Array | null = null;

export function serverKey(): Uint8Array {
  if (cached) return cached;
  const raw = process.env.SERVER_ENCRYPTION_KEY ?? "";
  let bytes: Uint8Array;
  try {
    bytes = base64ToBytes(raw);
  } catch {
    throw new Error("SERVER_ENCRYPTION_KEY must be base64.");
  }
  if (bytes.length !== 32) throw new Error("SERVER_ENCRYPTION_KEY must decode to 32 bytes.");
  cached = bytes;
  return bytes;
}

export function encryptTotpSecret(secret: string, userId: string): string {
  const nonce = randomBytes(12);
  const ciphertext = gcm(serverKey(), nonce, utf8(`lattix-totp:${userId}`)).encrypt(utf8(secret));
  return `${bytesToBase64(nonce)}.${bytesToBase64(ciphertext)}`;
}

export function decryptTotpSecret(payload: string, userId: string): string {
  const [nonceB64, cipherB64] = payload.split(".");
  if (!nonceB64 || !cipherB64) throw new Error("TOTP secret is damaged.");
  const plaintext = gcm(serverKey(), base64ToBytes(nonceB64), utf8(`lattix-totp:${userId}`)).decrypt(
    base64ToBytes(cipherB64),
  );
  return fromUtf8(plaintext);
}
