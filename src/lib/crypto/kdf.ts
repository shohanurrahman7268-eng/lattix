import { argon2idAsync } from "@noble/hashes/argon2.js";
import { ARGON2 } from "@/lib/crypto/params";
import { utf8 } from "@/lib/bytes";

export interface ArgonParams {
  t: number;
  m: number;
  p: number;
  dkLen: number;
}

export async function deriveArgon2id(
  password: string,
  salt: Uint8Array,
  params: ArgonParams = ARGON2,
): Promise<Uint8Array> {
  if (salt.length < 16) throw new Error("Argon2id salt must be at least 16 bytes.");
  return argon2idAsync(utf8(password), salt, {
    t: params.t,
    m: params.m,
    p: params.p,
    dkLen: params.dkLen,
  });
}
