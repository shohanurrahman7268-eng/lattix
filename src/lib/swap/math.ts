export function parseUnits(input: string, decimals: number): bigint | null {
  const trimmed = input.trim();
  if (!/^\d+(\.\d+)?$/.test(trimmed)) return null;
  if (decimals < 0 || decimals > 36) return null;
  const [whole, frac = ""] = trimmed.split(".");
  if (frac.length > decimals) return null;
  try {
    return BigInt(whole) * 10n ** BigInt(decimals) + BigInt(frac.padEnd(decimals, "0") || "0");
  } catch {
    return null;
  }
}

export function formatUnits(value: bigint, decimals: number, maxFraction = 6): string {
  const negative = value < 0n;
  const absolute = negative ? -value : value;
  const base = 10n ** BigInt(decimals);
  const whole = absolute / base;
  const fraction = (absolute % base).toString().padStart(decimals, "0").slice(0, maxFraction).replace(/0+$/, "");
  const text = fraction ? `${whole.toString()}.${fraction}` : whole.toString();
  return negative ? `-${text}` : text;
}

export function minAmountOut(amountOut: bigint, slippageBps: number): bigint {
  if (slippageBps < 0 || slippageBps > 10_000) throw new Error("Slippage is out of range.");
  return (amountOut * BigInt(10_000 - slippageBps)) / 10_000n;
}

/** Positive means the output is worth less in USD than the input. */
export function priceImpactPct(amountInUsd: number | null, amountOutUsd: number | null): number | null {
  if (amountInUsd == null || amountOutUsd == null || !(amountInUsd > 0)) return null;
  return ((amountInUsd - amountOutUsd) / amountInUsd) * 100;
}

export function impactLevel(impact: number | null): "ok" | "warn" | "high" {
  if (impact == null || impact < 1) return "ok";
  if (impact < 5) return "warn";
  return "high";
}

export function shortAddress(address: string): string {
  const value = address.trim();
  if (value.length < 12) return value;
  return `${value.slice(0, 6)}…${value.slice(-4)}`;
}

export function exchangesFromRoute(route: unknown): string[] {
  if (!Array.isArray(route)) return [];
  const names: string[] = [];
  for (const path of route) {
    if (!Array.isArray(path)) continue;
    for (const hop of path) {
      if (!hop || typeof hop !== "object") continue;
      const exchange = (hop as { exchange?: unknown }).exchange;
      if (typeof exchange === "string" && exchange && !names.includes(exchange)) names.push(exchange);
    }
  }
  return names;
}

export function isSlippageBps(value: number): boolean {
  return Number.isInteger(value) && value >= 1 && value <= 5_000;
}
