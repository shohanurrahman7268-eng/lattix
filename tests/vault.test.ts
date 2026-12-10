import { describe, expect, it } from "vitest";
import { bytesToBase64, bytesToHex, timingSafeEqual, base64ToBytes } from "@/lib/bytes";
import { decryptTrade, encryptTrade } from "@/lib/crypto/trades";
import { signCsvExport, verifyCsvExport } from "@/lib/crypto/sign-export";
import {
  createVault,
  formatRecoveryKey,
  parseRecoveryKey,
  publicKeyMatches,
  unlockWithPassword,
  unlockWithRecovery,
} from "@/lib/crypto/vault";
import type { Trade } from "@/lib/trades/types";

const password = "correct horse battery";

function sampleTrade(id: string): Trade {
  return {
    id,
    asset: "BTC/USDT",
    assetClass: "crypto",
    market: "futures",
    side: "long",
    entry: 100,
    exit: 110,
    size: 0.5,
    leverage: 5,
    fees: 1,
    stopLoss: 95,
    takeProfit: 120,
    openedAt: "2026-01-02T10:00:00.000Z",
    closedAt: "2026-01-02T12:00:00.000Z",
    strategy: "breakout",
    emotion: "calm",
    mistake: "",
    notes: "held through the first pullback",
    screenshot: null,
  };
}

describe("vault", () => {
  it("round-trips the data key through the password and the recovery key", async () => {
    const created = await createVault(password);
    const viaPassword = await unlockWithPassword(created.record, password);
    const viaRecovery = unlockWithRecovery(created.record, created.recoveryKey);
    expect(timingSafeEqual(viaPassword.dek, created.unlocked.dek)).toBe(true);
    expect(timingSafeEqual(viaRecovery.dek, created.unlocked.dek)).toBe(true);
    expect(publicKeyMatches(created.record, viaPassword)).toBe(true);
    expect(parseRecoveryKey(formatRecoveryKey(created.recoveryKey))).toEqual(created.recoveryKey);
    const stored = JSON.stringify(created.record);
    expect(stored.includes(bytesToHex(created.recoveryKey))).toBe(false);
    expect(stored.includes(bytesToBase64(created.unlocked.dek))).toBe(false);
  });

  it("rejects a wrong password and a damaged ML-KEM ciphertext", async () => {
    const created = await createVault(password);
    await expect(unlockWithPassword(created.record, "not the password")).rejects.toThrow(/password/i);
    const broken = { ...created.record };
    const bytes = base64ToBytes(broken.kemCiphertext);
    bytes[20] ^= 0xff;
    broken.kemCiphertext = bytesToBase64(bytes);
    await expect(unlockWithPassword(broken, password)).rejects.toThrow(/data key|damaged|decryption/i);
  });

  it("encrypts a trade so the server blob does not contain the plaintext", async () => {
    const created = await createVault(password);
    const trade = sampleTrade(crypto.randomUUID());
    const ciphertext = encryptTrade(created.unlocked.dek, trade);
    const raw = Buffer.from(base64ToBytes(ciphertext)).toString("utf8");
    expect(raw.includes("BTC/USDT")).toBe(false);
    expect(raw.includes("breakout")).toBe(false);
    expect(decryptTrade(created.unlocked.dek, trade.id, ciphertext)).toEqual(trade);
    expect(() => decryptTrade(created.unlocked.dek, crypto.randomUUID(), ciphertext)).toThrow();
  });

  it("signs a CSV with ML-DSA-65 and rejects a tampered file", async () => {
    const created = await createVault(password);
    const csv = "asset,entry\nBTC/USDT,100\n";
    const signed = signCsvExport(csv, created.unlocked.dsaSecretKey, created.unlocked.dsaPublicKey);
    expect(verifyCsvExport(signed).valid).toBe(true);
    expect(verifyCsvExport({ ...signed, csv: csv.replace("100", "101") }).valid).toBe(false);
  });
});
