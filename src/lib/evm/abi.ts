const ADDRESS = /^0x[a-fA-F0-9]{40}$/;

export function isAddress(value: string): boolean {
  return ADDRESS.test(value.trim());
}

function word(value: string): string {
  return value.toLowerCase().replace(/^0x/, "").padStart(64, "0");
}

function uintWord(value: bigint): string {
  if (value < 0n) throw new Error("uint cannot be negative");
  return value.toString(16).padStart(64, "0");
}

export function encodeApprove(spender: string, amount: bigint): string {
  if (!isAddress(spender)) throw new Error("Spender is not an address.");
  return `0x095ea7b3${word(spender)}${uintWord(amount)}`;
}

export function encodeAllowanceCall(owner: string, spender: string): string {
  if (!isAddress(owner) || !isAddress(spender)) throw new Error("Allowance call needs two addresses.");
  return `0xdd62ed3e${word(owner)}${word(spender)}`;
}

export function encodeBalanceCall(owner: string): string {
  if (!isAddress(owner)) throw new Error("Balance call needs an owner.");
  return `0x70a08231${word(owner)}`;
}

export function encodeSymbolCall(): string {
  return "0x95d89b41";
}

export function encodeDecimalsCall(): string {
  return "0x313ce567";
}

export function decodeUint(hex: string): bigint {
  const body = hex.trim().replace(/^0x/, "");
  if (!body || !/^[0-9a-fA-F]+$/.test(body)) return 0n;
  return BigInt(`0x${body}`);
}

export function decodeAbiString(hex: string): string {
  const body = hex.trim().replace(/^0x/, "");
  if (body.length < 128) return "";
  const offset = Number(decodeUint(body.slice(0, 64))) * 2;
  if (!Number.isFinite(offset) || offset + 64 > body.length) return "";
  const length = Number(decodeUint(body.slice(offset, offset + 64)));
  if (!Number.isFinite(length) || length < 0 || length > 128) return "";
  const data = body.slice(offset + 64, offset + 64 + length * 2);
  const bytes: number[] = [];
  for (let i = 0; i < data.length; i += 2) bytes.push(Number.parseInt(data.slice(i, i + 2), 16));
  return String.fromCharCode(...bytes.filter((byte) => byte > 0));
}
