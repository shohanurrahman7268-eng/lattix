import { ml_kem768 } from "@noble/post-quantum/ml-kem.js";
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import { x25519 } from "@noble/curves/ed25519.js";
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import {
  base64ToBytes,
  bytesToBase64,
  concat,
  decodeParts,
  encodeParts,
  randomBytes,
  timingSafeEqual,
  utf8,
} from "@/lib/bytes";
import { open, seal } from "@/lib/crypto/aead";
import { deriveArgon2id } from "@/lib/crypto/kdf";
import {
  AAD_DEK,
  AAD_PRIVATE_KEYS,
  AAD_RECOVERY,
  ARGON2,
  CRYPTO_VERSION,
  HYBRID_INFO,
  HYBRID_SALT_LABEL,
} from "@/lib/crypto/params";

/**
 * Lattix vault hybrid v1.
 *
 * The data key (DEK) is random. It is wrapped by AES-256-GCM under a key from HKDF-SHA-256.
 * HKDF's input key material is the concatenation of two shared secrets:
 *   - ML-KEM-768 (FIPS 203) encapsulated to the user's ML-KEM public key
 *   - X25519 between an ephemeral key and the user's X25519 public key
 * The salt binds the ML-KEM ciphertext and every public key, so swapped fields do not
 * decrypt under a different honest wrap. Both secrets are required.
 *
 * ML-KEM, X25519, and ML-DSA private keys are then encrypted with AES-256-GCM under a key
 * derived from the password with Argon2id. A separate 256-bit recovery key wraps those
 * private keys and the DEK directly. The server is given only SHA-256(recovery key).
 *
 * This file is the construction the Security page describes. It deliberately does not use
 * @noble/post-quantum's hybrid presets: that module documents them as an interim API.
 */

export interface VaultRecord {
  kdfSalt: string;
  kdfMemory: number;
  kdfIterations: number;
  kdfParallelism: number;
  encryptedPrivateKeys: string;
  kemPublicKey: string;
  kemCiphertext: string;
  x25519PublicKey: string;
  ephPublicKey: string;
  wrappedDek: string;
  recoveryEnvelope: string;
  recoveryVerifier: string;
  dsaPublicKey: string;
  cryptoVersion: number;
}

export interface UnlockedSecrets {
  dek: Uint8Array;
  kemSecretKey: Uint8Array;
  x25519SecretKey: Uint8Array;
  dsaSecretKey: Uint8Array;
  dsaPublicKey: Uint8Array;
}

export interface CreatedVault {
  record: VaultRecord;
  recoveryKey: Uint8Array;
  unlocked: UnlockedSecrets;
}

function hybridWrapKey(
  sharedKem: Uint8Array,
  sharedX: Uint8Array,
  kemCiphertext: Uint8Array,
  kemPublic: Uint8Array,
  ephPublic: Uint8Array,
  xPublic: Uint8Array,
): Uint8Array {
  const salt = sha256(
    concat([utf8(HYBRID_SALT_LABEL), kemCiphertext, kemPublic, ephPublic, xPublic]),
  );
  return hkdf(sha256, concat([sharedKem, sharedX]), salt, utf8(HYBRID_INFO), 32);
}

function wrapDek(
  dek: Uint8Array,
  kemPublic: Uint8Array,
  xSecret: Uint8Array,
  xPublic: Uint8Array,
): { kemCiphertext: Uint8Array; ephPublic: Uint8Array; wrappedDek: string } {
  const encapsulated = ml_kem768.encapsulate(kemPublic);
  const eph = x25519.keygen();
  const sharedX = x25519.getSharedSecret(eph.secretKey, xPublic);
  const expected = x25519.getSharedSecret(xSecret, eph.publicKey);
  if (!timingSafeEqual(sharedX, expected)) throw new Error("X25519 shared secret mismatch.");
  const wrapKey = hybridWrapKey(
    encapsulated.sharedSecret,
    sharedX,
    encapsulated.cipherText,
    kemPublic,
    eph.publicKey,
    xPublic,
  );
  return {
    kemCiphertext: encapsulated.cipherText,
    ephPublic: eph.publicKey,
    wrappedDek: seal(wrapKey, dek, AAD_DEK),
  };
}

function unwrapDek(record: VaultRecord, kemSecret: Uint8Array, xSecret: Uint8Array): Uint8Array {
  const kemPublic = base64ToBytes(record.kemPublicKey);
  const kemCiphertext = base64ToBytes(record.kemCiphertext);
  const ephPublic = base64ToBytes(record.ephPublicKey);
  const xPublic = base64ToBytes(record.x25519PublicKey);
  const sharedKem = ml_kem768.decapsulate(kemCiphertext, kemSecret);
  const sharedX = x25519.getSharedSecret(xSecret, ephPublic);
  const wrapKey = hybridWrapKey(sharedKem, sharedX, kemCiphertext, kemPublic, ephPublic, xPublic);
  const dek = open(wrapKey, record.wrappedDek, AAD_DEK);
  if (dek.length !== 32) throw new Error("Decryption failed.");
  return dek;
}

function privateBlob(secrets: Pick<UnlockedSecrets, "kemSecretKey" | "x25519SecretKey" | "dsaSecretKey">): Uint8Array {
  return encodeParts([secrets.kemSecretKey, secrets.x25519SecretKey, secrets.dsaSecretKey]);
}

export function recoveryVerifier(recoveryKey: Uint8Array): string {
  return bytesToHex(sha256(recoveryKey));
}

export function formatRecoveryKey(recoveryKey: Uint8Array): string {
  const hex = bytesToHex(recoveryKey).toUpperCase();
  return hex.match(/.{4}/g)?.join("-") ?? hex;
}

export function parseRecoveryKey(input: string): Uint8Array {
  const hex = input.trim().replace(/[^0-9a-fA-F]/g, "");
  if (hex.length !== 64) {
    throw new Error("Recovery key should be 64 hex characters (dashes are fine).");
  }
  return hexToRecovery(hex);
}

function hexToRecovery(hex: string): Uint8Array {
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i += 1) out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export async function createVault(password: string): Promise<CreatedVault> {
  const dek = randomBytes(32);
  const kem = ml_kem768.keygen();
  const xPair = x25519.keygen();
  const dsa = ml_dsa65.keygen();
  const wrapped = wrapDek(dek, kem.publicKey, xPair.secretKey, xPair.publicKey);
  const secrets: UnlockedSecrets = {
    dek,
    kemSecretKey: kem.secretKey,
    x25519SecretKey: xPair.secretKey,
    dsaSecretKey: dsa.secretKey,
    dsaPublicKey: dsa.publicKey,
  };
  const blob = privateBlob(secrets);
  const kdfSalt = randomBytes(16);
  const kek = await deriveArgon2id(password, kdfSalt, ARGON2);
  const recoveryKey = randomBytes(32);
  const record: VaultRecord = {
    kdfSalt: bytesToBase64(kdfSalt),
    kdfMemory: ARGON2.m,
    kdfIterations: ARGON2.t,
    kdfParallelism: ARGON2.p,
    encryptedPrivateKeys: seal(kek, blob, AAD_PRIVATE_KEYS),
    kemPublicKey: bytesToBase64(kem.publicKey),
    kemCiphertext: bytesToBase64(wrapped.kemCiphertext),
    x25519PublicKey: bytesToBase64(xPair.publicKey),
    ephPublicKey: bytesToBase64(wrapped.ephPublic),
    wrappedDek: wrapped.wrappedDek,
    recoveryEnvelope: seal(recoveryKey, encodeParts([kem.secretKey, xPair.secretKey, dsa.secretKey, dek]), AAD_RECOVERY),
    recoveryVerifier: recoveryVerifier(recoveryKey),
    dsaPublicKey: bytesToBase64(dsa.publicKey),
    cryptoVersion: CRYPTO_VERSION,
  };
  return { record, recoveryKey, unlocked: secrets };
}

function paramsOf(record: VaultRecord) {
  return {
    t: record.kdfIterations,
    m: record.kdfMemory,
    p: record.kdfParallelism,
    dkLen: 32,
  };
}

export async function unlockWithPassword(record: VaultRecord, password: string): Promise<UnlockedSecrets> {
  if (record.cryptoVersion !== CRYPTO_VERSION) throw new Error("This vault version is not supported.");
  const kek = await deriveArgon2id(password, base64ToBytes(record.kdfSalt), paramsOf(record));
  let parts: Uint8Array[];
  try {
    parts = decodeParts(open(kek, record.encryptedPrivateKeys, AAD_PRIVATE_KEYS), 3);
  } catch {
    throw new Error("Could not unlock the vault. Check the password.");
  }
  const kemSecretKey = parts[0]!;
  const x25519SecretKey = parts[1]!;
  const dsaSecretKey = parts[2]!;
  let dek: Uint8Array;
  try {
    dek = unwrapDek(record, kemSecretKey, x25519SecretKey);
  } catch {
    throw new Error("Could not unwrap the data key. The vault may be damaged.");
  }
  return {
    dek,
    kemSecretKey,
    x25519SecretKey,
    dsaSecretKey,
    dsaPublicKey: base64ToBytes(record.dsaPublicKey),
  };
}

export function unlockWithRecovery(record: VaultRecord, recoveryKey: Uint8Array): UnlockedSecrets {
  if (recoveryKey.length !== 32) throw new Error("Recovery key must be 32 bytes.");
  let parts: Uint8Array[];
  try {
    parts = decodeParts(open(recoveryKey, record.recoveryEnvelope, AAD_RECOVERY), 4);
  } catch {
    throw new Error("Could not open the recovery envelope. Check the recovery key.");
  }
  const dek = parts[3]!;
  if (dek.length !== 32) throw new Error("Recovery envelope is invalid.");
  return {
    dek,
    kemSecretKey: parts[0]!,
    x25519SecretKey: parts[1]!,
    dsaSecretKey: parts[2]!,
    dsaPublicKey: base64ToBytes(record.dsaPublicKey),
  };
}

export async function rewrapPrivateKeys(password: string, secrets: UnlockedSecrets): Promise<Pick<
  VaultRecord,
  "kdfSalt" | "kdfMemory" | "kdfIterations" | "kdfParallelism" | "encryptedPrivateKeys"
>> {
  const kdfSalt = randomBytes(16);
  const kek = await deriveArgon2id(password, kdfSalt, ARGON2);
  return {
    kdfSalt: bytesToBase64(kdfSalt),
    kdfMemory: ARGON2.m,
    kdfIterations: ARGON2.t,
    kdfParallelism: ARGON2.p,
    encryptedPrivateKeys: seal(kek, privateBlob(secrets), AAD_PRIVATE_KEYS),
  };
}

export function rotateRecovery(secrets: UnlockedSecrets): {
  recoveryKey: Uint8Array;
  recoveryEnvelope: string;
  recoveryVerifier: string;
} {
  const recoveryKey = randomBytes(32);
  return {
    recoveryKey,
    recoveryEnvelope: seal(
      recoveryKey,
      encodeParts([secrets.kemSecretKey, secrets.x25519SecretKey, secrets.dsaSecretKey, secrets.dek]),
      AAD_RECOVERY,
    ),
    recoveryVerifier: recoveryVerifier(recoveryKey),
  };
}

export function publicKeyMatches(record: VaultRecord, unlocked: UnlockedSecrets): boolean {
  const derived = ml_dsa65.getPublicKey(unlocked.dsaSecretKey);
  return timingSafeEqual(derived, base64ToBytes(record.dsaPublicKey));
}
