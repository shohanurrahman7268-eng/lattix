import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import { base64ToBytes, bytesToBase64, utf8 } from "@/lib/bytes";
import { EXPORT_CONTEXT } from "@/lib/crypto/params";

export interface SignedExport {
  version: 1;
  algorithm: "ML-DSA-65";
  context: typeof EXPORT_CONTEXT;
  publicKey: string;
  signedAt: string;
  csv: string;
  signature: string;
}

export function signCsvExport(csv: string, dsaSecretKey: Uint8Array, dsaPublicKey: Uint8Array): SignedExport {
  const message = utf8(csv);
  const context = utf8(EXPORT_CONTEXT);
  const signature = ml_dsa65.sign(message, dsaSecretKey, { context });
  return {
    version: 1,
    algorithm: "ML-DSA-65",
    context: EXPORT_CONTEXT,
    publicKey: bytesToBase64(dsaPublicKey),
    signedAt: new Date().toISOString(),
    csv,
    signature: bytesToBase64(signature),
  };
}

export function verifyCsvExport(bundle: SignedExport): { valid: boolean; reason?: string } {
  if (bundle.version !== 1 || bundle.algorithm !== "ML-DSA-65" || bundle.context !== EXPORT_CONTEXT) {
    return { valid: false, reason: "Unsupported export format." };
  }
  try {
    const valid = ml_dsa65.verify(base64ToBytes(bundle.signature), utf8(bundle.csv), base64ToBytes(bundle.publicKey), {
      context: utf8(EXPORT_CONTEXT),
    });
    return valid ? { valid: true } : { valid: false, reason: "Signature does not match this file." };
  } catch {
    return { valid: false, reason: "Signature or public key is malformed." };
  }
}
