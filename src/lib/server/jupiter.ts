import { VersionedTransaction } from "@solana/web3.js";
import { decodeBase64 } from "@/lib/solana/base64";
import { assertJupiterQuoteRequest, assertJupiterSwapRequest, normalizeJupiterQuote, type JupiterQuote } from "@/lib/solana/quote";

const JUPITER = "https://lite-api.jup.ag/swap/v1";

export interface JupiterDeps {
  fetch?: typeof fetch;
}

async function jupiterError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: unknown; message?: unknown };
    const message = typeof body.error === "string" ? body.error : typeof body.message === "string" ? body.message : "";
    if (message && message.length < 180 && !message.toLowerCase().includes("key")) return message;
  } catch {
    return `Jupiter request failed (${response.status})`;
  }
  return `Jupiter request failed (${response.status})`;
}

export async function quoteJupiter(
  input: { inputMint: string; outputMint: string; amount: string; slippageBps: number },
  deps: JupiterDeps = {},
): Promise<JupiterQuote> {
  assertJupiterQuoteRequest(input);
  const fetchImpl = deps.fetch ?? fetch;
  const params = new URLSearchParams({
    inputMint: input.inputMint,
    outputMint: input.outputMint,
    amount: input.amount,
    slippageBps: String(input.slippageBps),
    restrictIntermediateTokens: "true",
  });
  let response: Response;
  try {
    response = await fetchImpl(`${JUPITER}/quote?${params.toString()}`, {
      headers: { accept: "application/json", "user-agent": "Lattix/1.0" },
      signal: AbortSignal.timeout(12_000),
    });
  } catch {
    throw new Error("Jupiter did not return a quote.");
  }
  if (!response.ok) throw new Error(await jupiterError(response));
  return normalizeJupiterQuote(await response.json(), input);
}

export async function buildJupiterSwap(
  input: { quoteResponse: unknown; userPublicKey: string },
  deps: JupiterDeps = {},
): Promise<{ transaction: string; lastValidBlockHeight: number | null }> {
  const quoteResponse = assertJupiterSwapRequest(input);
  const fetchImpl = deps.fetch ?? fetch;
  let response: Response;
  try {
    response = await fetchImpl(`${JUPITER}/swap`, {
      method: "POST",
      headers: { accept: "application/json", "content-type": "application/json", "user-agent": "Lattix/1.0" },
      body: JSON.stringify({
        quoteResponse,
        userPublicKey: input.userPublicKey,
        wrapAndUnwrapSol: true,
        dynamicComputeUnitLimit: true,
      }),
      signal: AbortSignal.timeout(12_000),
    });
  } catch {
    throw new Error("Jupiter did not return a transaction.");
  }
  if (!response.ok) throw new Error(await jupiterError(response));
  const body = (await response.json()) as { swapTransaction?: unknown; lastValidBlockHeight?: unknown };
  if (typeof body.swapTransaction !== "string" || body.swapTransaction.length < 32 || body.swapTransaction.length > 8_000) {
    throw new Error("Jupiter did not return a transaction.");
  }
  try {
    VersionedTransaction.deserialize(decodeBase64(body.swapTransaction));
  } catch {
    throw new Error("Jupiter did not return a transaction.");
  }
  const height = typeof body.lastValidBlockHeight === "number" ? body.lastValidBlockHeight : null;
  return { transaction: body.swapTransaction, lastValidBlockHeight: height };
}
