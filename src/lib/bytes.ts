import { bytesToHex, hexToBytes, randomBytes } from "@noble/hashes/utils.js";

export { bytesToHex, hexToBytes, randomBytes };

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export function utf8(value: string): Uint8Array {
  return textEncoder.encode(value);
}

export function fromUtf8(bytes: Uint8Array): string {
  return textDecoder.decode(bytes);
}

export function concat(parts: Uint8Array[]): Uint8Array {
  const length = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function base64ToBytes(value: string): Uint8Array {
  const cleaned = value.replace(/\s/g, "");
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(cleaned) || cleaned.length % 4 === 1) {
    throw new Error("Invalid base64.");
  }
  const binary = atob(cleaned);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function randomToken(): string {
  return bytesToBase64Url(randomBytes(32));
}

export function timingSafeEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) diff |= left[i]! ^ right[i]!;
  return diff === 0;
}

/** Version byte + uint32-be length prefixes. */
export function encodeParts(parts: Uint8Array[]): Uint8Array {
  const size = 1 + parts.reduce((sum, part) => sum + 4 + part.length, 0);
  const out = new Uint8Array(size);
  out[0] = 1;
  const view = new DataView(out.buffer);
  let offset = 1;
  for (const part of parts) {
    view.setUint32(offset, part.length);
    offset += 4;
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

export function decodeParts(blob: Uint8Array, count: number): Uint8Array[] {
  if (blob.length < 1 || blob[0] !== 1) throw new Error("Unknown blob version.");
  const view = new DataView(blob.buffer, blob.byteOffset, blob.byteLength);
  const parts: Uint8Array[] = [];
  let offset = 1;
  for (let i = 0; i < count; i += 1) {
    if (offset + 4 > blob.length) throw new Error("Truncated blob.");
    const length = view.getUint32(offset);
    offset += 4;
    if (length > blob.length - offset) throw new Error("Truncated blob.");
    parts.push(blob.slice(offset, offset + length));
    offset += length;
  }
  if (offset !== blob.length) throw new Error("Blob has trailing bytes.");
  return parts;
}
