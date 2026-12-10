/** OWASP minimum Argon2id parameters (RFC 9106), memory in kibibytes. */
export const ARGON2 = {
  t: 2,
  m: 19456,
  p: 1,
  dkLen: 32,
} as const;

export const CRYPTO_VERSION = 1;

export const AAD_PRIVATE_KEYS = "lattix-sk-v1";
export const AAD_DEK = "lattix-dek-v1";
export const AAD_RECOVERY = "lattix-recovery-v1";
export const AAD_TRADE_PREFIX = "lattix-trade-v1:";
export const EXPORT_CONTEXT = "lattix-export-v1";
export const HYBRID_SALT_LABEL = "lattix-hybrid-salt-v1";
export const HYBRID_INFO = "lattix-hybrid-dek-v1";

export const MAX_TRADES = 5000;
export const MAX_CIPHERTEXT_CHARS = 1_800_000;
