/** Common bases so older rows without a stored CoinGecko id can still be marked. */
const SYMBOLS: Record<string, string> = {
  btc: "bitcoin",
  eth: "ethereum",
  sol: "solana",
  wsol: "solana",
  jup: "jupiter-exchange-solana",
  bonk: "bonk",
  wif: "dogwifcoin",
  xrp: "ripple",
  ada: "cardano",
  doge: "dogecoin",
  bnb: "binancecoin",
  avax: "avalanche-2",
  link: "chainlink",
  dot: "polkadot",
  ltc: "litecoin",
  ton: "the-open-network",
  trx: "tron",
  sui: "sui",
  hbar: "hedera-hashgraph",
  bch: "bitcoin-cash",
  uni: "uniswap",
  near: "near",
  apt: "aptos",
  atom: "cosmos",
  matic: "matic-network",
  pol: "polygon-ecosystem-token",
};

const COIN_ID = /^[a-z0-9-]+$/;

export function coinIdForTrade(trade: { assetClass: string; asset: string; coinId?: string | null }): string | null {
  if (trade.assetClass !== "crypto") return null;
  const stored = trade.coinId?.trim().toLowerCase();
  if (stored && COIN_ID.test(stored)) return stored;
  const base = trade.asset.split(/[/\s]/)[0]?.replace(/[^a-zA-Z0-9]/g, "").toLowerCase() ?? "";
  return SYMBOLS[base] ?? null;
}
