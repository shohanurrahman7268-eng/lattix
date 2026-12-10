import { gcm } from "@noble/ciphers/aes.js";
import { base64ToBytes, bytesToBase64, randomBytes, utf8 } from "@/lib/bytes";

/**
 * AES-256-GCM envelope: version (1) || 12-byte nonce || ciphertext+tag.
 * A fresh random nonce is generated for every seal under the same key.
 * A personal journal stays far below the nonce budget where random 96-bit nonces collide.
 */
export function seal(key: Uint8Array, plaintext: Uint8Array, aad: Uint8Array | string): string {
  if (key.length !== 32) throw new Error("AES-256-GCM requires a 32-byte key.");
  const associated = typeof aad === "string" ? utf8(aad) : aad;
  const nonce = randomBytes(12);
  // Copy views. Some cipher implementations read the underlying buffer past a subarray.
  const ciphertext = gcm(key.slice(), nonce, associated.slice()).encrypt(plaintext.slice());
  const out = new Uint8Array(1 + nonce.length + ciphertext.length);
  out[0] = 1;
  out.set(nonce, 1);
  out.set(ciphertext, 13);
  return bytesToBase64(out);
}

export function open(key: Uint8Array, envelope: string, aad: Uint8Array | string): Uint8Array {
  if (key.length !== 32) throw new Error("AES-256-GCM requires a 32-byte key.");
  const associated = typeof aad === "string" ? utf8(aad) : aad;
  let bytes: Uint8Array;
  try {
    bytes = base64ToBytes(envelope);
  } catch {
    throw new Error("Decryption failed.");
  }
  if (bytes.length < 1 + 12 + 16 || bytes[0] !== 1) throw new Error("Decryption failed.");
  const nonce = bytes.slice(1, 13);
  const ciphertext = bytes.slice(13);
  try {
    return gcm(key.slice(), nonce, associated.slice()).decrypt(ciphertext);
  } catch {
    throw new Error("Decryption failed.");
  }
}
