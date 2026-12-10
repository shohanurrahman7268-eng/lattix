import { fromUtf8, utf8 } from "@/lib/bytes";
import { open, seal } from "@/lib/crypto/aead";
import { AAD_TRADE_PREFIX } from "@/lib/crypto/params";
import { tradeSchema, type Trade } from "@/lib/trades/types";

export function encryptTrade(dek: Uint8Array, trade: Trade): string {
  const parsed = tradeSchema.parse(trade);
  return seal(dek, utf8(JSON.stringify(parsed)), `${AAD_TRADE_PREFIX}${parsed.id}`);
}

export function decryptTrade(dek: Uint8Array, id: string, ciphertext: string): Trade {
  const plaintext = fromUtf8(open(dek, ciphertext, `${AAD_TRADE_PREFIX}${id}`));
  const parsed = tradeSchema.parse(JSON.parse(plaintext));
  if (parsed.id !== id) throw new Error("Trade id does not match the sealed record.");
  return parsed;
}
