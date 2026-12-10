import { ARGON2 } from "@/lib/crypto/params";
import { deriveArgon2id, type ArgonParams } from "@/lib/crypto/kdf";
import { base64ToBytes, bytesToBase64, randomBytes, timingSafeEqual, utf8 } from "@/lib/bytes";
import { sha256 } from "@noble/hashes/sha2.js";

const DUMMY_SALT = sha256(utf8("lattix-dummy-salt-v1")).slice(0, 16);

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const digest = await deriveArgon2id(password, salt, ARGON2);
  return encodeHash(salt, digest, ARGON2);
}

export async function verifyPassword(password: string, encoded: string | null): Promise<boolean> {
  const parsed = encoded ? parseHash(encoded) : null;
  const salt = parsed?.salt ?? DUMMY_SALT;
  const params = parsed?.params ?? ARGON2;
  const digest = await deriveArgon2id(password, salt, params);
  if (!parsed) return false;
  return timingSafeEqual(digest, parsed.digest);
}

function encodeHash(
  salt: Uint8Array,
  digest: Uint8Array,
  params: { m: number; t: number; p: number },
): string {
  return `argon2id$v=19$m=${params.m},t=${params.t},p=${params.p}$${bytesToBase64(salt)}$${bytesToBase64(digest)}`;
}

function parseHash(encoded: string): { salt: Uint8Array; digest: Uint8Array; params: ArgonParams } | null {
  const parts = encoded.split("$");
  if (parts.length !== 5 || parts[0] !== "argon2id") return null;
  const costs = Object.fromEntries(
    (parts[2] ?? "").split(",").map((piece) => {
      const [key, value] = piece.split("=");
      return [key, Number(value)];
    }),
  );
  if (!costs.m || !costs.t || !costs.p) return null;
  try {
    return {
      salt: base64ToBytes(parts[3] ?? ""),
      digest: base64ToBytes(parts[4] ?? ""),
      params: { m: costs.m, t: costs.t, p: costs.p, dkLen: 32 },
    };
  } catch {
    return null;
  }
}
