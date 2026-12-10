import { encryptTrade } from "@/lib/crypto/trades";
import { createVault } from "@/lib/crypto/vault";

const base = "http://127.0.0.1:3000";
const email = `smoke-${Date.now()}@lattix.test`;
const password = "lattice-journal-1";

function cookiesFrom(response: Response): string {
  return (response.headers.getSetCookie?.() ?? []).map((cookie) => cookie.split(";")[0]).join("; ");
}

async function call(path: string, body: unknown, cookie = "", method = "POST") {
  const headers = new Headers({ "x-lattix-request": "1", "content-type": "application/json" });
  if (cookie) {
    headers.set("cookie", cookie);
    const csrf = cookie.split("; ").find((part) => part.startsWith("lattix_csrf="))?.slice("lattix_csrf=".length);
    if (csrf) headers.set("x-csrf-token", decodeURIComponent(csrf));
  }
  const response = await fetch(base + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`${method} ${path} -> ${response.status} ${JSON.stringify(data)}`);
  return { data, cookie: cookiesFrom(response) || cookie };
}

const created = await createVault(password);
const signup = await call("/api/auth/signup", { email, password, vault: created.record });
let cookie = signup.cookie;
await call("/api/auth/me", undefined, cookie, "GET");
await call("/api/auth/totp/setup", {}, cookie);
const tradeId = crypto.randomUUID();
const ciphertext = encryptTrade(created.unlocked.dek, {
  id: tradeId,
  asset: "BTC/USDT",
  assetClass: "crypto",
  market: "futures",
  side: "long",
  entry: 100,
  exit: 112,
  size: 0.2,
  leverage: 2,
  fees: 1,
  stopLoss: 95,
  takeProfit: null,
  openedAt: "2026-06-01T10:00:00.000Z",
  closedAt: "2026-06-01T12:00:00.000Z",
  strategy: "smoke",
  emotion: "calm",
  mistake: "",
  notes: "cross-route",
  screenshot: null,
});
await call("/api/trades", { id: tradeId, ciphertext }, cookie);
const listed = await call("/api/trades", undefined, cookie, "GET");
const count = (listed.data as { trades: unknown[] }).trades.length;
if (count < 1) throw new Error("trade was not visible from the list route");
console.log("cross-route session ok", email, "trades", count);
