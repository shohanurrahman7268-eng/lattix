import { Secret, TOTP } from "otpauth";
import { describe, expect, it } from "vitest";
import { DELETE as deleteTradePost, PUT as updateTradePost } from "@/app/api/trades/[id]/route";
import { POST as batchPost } from "@/app/api/trades/batch/route";
import { GET as listTradesPost, POST as createTradePost } from "@/app/api/trades/route";
import { DELETE as deleteAccountPost } from "@/app/api/auth/account/route";
import { POST as loginPost } from "@/app/api/auth/login/route";
import { GET as mePost } from "@/app/api/auth/me/route";
import { POST as logoutPost } from "@/app/api/auth/logout/route";
import { POST as recoverPost } from "@/app/api/auth/recover/route";
import { POST as signupPost } from "@/app/api/auth/signup/route";
import { POST as enableTotpPost } from "@/app/api/auth/totp/enable/route";
import { POST as totpPost } from "@/app/api/auth/totp/route";
import { POST as setupTotpPost } from "@/app/api/auth/totp/setup/route";

type RouteHandler = (req: Request, context: { params: Promise<Record<string, string>> }) => Promise<Response>;

function bind(handler: RouteHandler) {
  return (req: Request, params: Record<string, string> = {}) => handler(req, { params: Promise.resolve(params) });
}

const deleteTradeRoute = bind(deleteTradePost);
const updateTradeRoute = bind(updateTradePost);
const batchRoute = bind(batchPost);
const listTradesRoute = bind(listTradesPost);
const createTradeRoute = bind(createTradePost);
const deleteAccountRoute = bind(deleteAccountPost);
const loginRoute = bind(loginPost);
const meRoute = bind(mePost);
const logoutRoute = bind(logoutPost);
const recoverRoute = bind(recoverPost);
const signupRoute = bind(signupPost);
const enableTotpRoute = bind(enableTotpPost);
const totpRoute = bind(totpPost);
const setupTotpRoute = bind(setupTotpPost);
import { bytesToHex, timingSafeEqual } from "@/lib/bytes";
import { decryptTrade, encryptTrade } from "@/lib/crypto/trades";
import {
  createVault,
  formatRecoveryKey,
  rewrapPrivateKeys,
  unlockWithPassword,
  unlockWithRecovery,
  type VaultRecord,
} from "@/lib/crypto/vault";
import type { Trade } from "@/lib/trades/types";

const password = "lattice-journal-pass";

function cookieHeader(response: Response): string {
  const setCookies = response.headers.getSetCookie?.() ?? [];
  return setCookies.map((cookie) => cookie.split(";")[0]).join("; ");
}

function request(path: string, body: unknown, cookie = "", method = "POST"): Request {
  const headers = new Headers({
    "content-type": "application/json",
    "x-lattix-request": "1",
    "x-forwarded-for": "203.0.113.10",
  });
  if (cookie) {
    headers.set("cookie", cookie);
    const csrf = cookie
      .split("; ")
      .find((part) => part.startsWith("lattix_csrf="))
      ?.slice("lattix_csrf=".length);
    if (csrf) headers.set("x-csrf-token", decodeURIComponent(csrf));
  }
  return new Request(`http://lattix.test${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function codeAt(base32: string, when: number): string {
  const totp = new TOTP({
    issuer: "Lattix",
    label: "Lattix",
    algorithm: "SHA1",
    digits: 6,
    period: 30,
    secret: Secret.fromBase32(base32),
  });
  return totp.generate({ timestamp: when });
}

function sample(id: string, notes: string): Trade {
  return {
    id,
    asset: "BTC/USDT",
    assetClass: "crypto",
    market: "futures",
    side: "long",
    entry: 64000,
    exit: 66000,
    size: 0.1,
    leverage: 3,
    fees: 12,
    stopLoss: 63000,
    takeProfit: 68000,
    openedAt: "2026-05-01T08:00:00.000Z",
    closedAt: "2026-05-01T16:00:00.000Z",
    strategy: "breakout",
    emotion: "calm",
    mistake: "",
    notes,
    screenshot: null,
  };
}

describe("auth and journal API", () => {
  it("signs up, seals trades, requires TOTP, and restores the vault with the recovery key", async () => {
    const email = "trader@lattix.test";
    const created = await createVault(password);
    const signup = await signupRoute(request("/api/auth/signup", { email, password, vault: created.record }));
    expect(signup.status).toBe(201);
    let cookie = cookieHeader(signup);
    const me = await meRoute(request("/api/auth/me", undefined, cookie, "GET"));
    expect(me.status).toBe(200);
    const meBody = (await me.json()) as { user: { email: string; totpEnabled: boolean }; vault: VaultRecord };
    expect(meBody.user.email).toBe(email);
    expect(meBody.user.totpEnabled).toBe(false);

    const unlocked = await unlockWithPassword(meBody.vault, password);
    expect(timingSafeEqual(unlocked.dek, created.unlocked.dek)).toBe(true);

    const trade = sample(crypto.randomUUID(), "first fill");
    const ciphertext = encryptTrade(unlocked.dek, trade);
    expect(Buffer.from(ciphertext, "base64").toString("utf8").includes("BTC/USDT")).toBe(false);
    const createdTrade = await createTradeRoute(request("/api/trades", { id: trade.id, ciphertext }, cookie));
    expect(createdTrade.status).toBe(201);

    const denied = await createTradeRoute(
      new Request("http://lattix.test/api/trades", {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({ id: crypto.randomUUID(), ciphertext }),
      }),
    );
    expect(denied.status).toBe(403);

    const listed = await listTradesRoute(request("/api/trades", undefined, cookie, "GET"));
    const listedBody = (await listed.json()) as { trades: { id: string; ciphertext: string }[] };
    expect(decryptTrade(unlocked.dek, trade.id, listedBody.trades[0]!.ciphertext).notes).toBe("first fill");

    const edited = { ...trade, notes: "scaled out" };
    const updated = await updateTradeRoute(
      request(`/api/trades/${trade.id}`, { id: trade.id, ciphertext: encryptTrade(unlocked.dek, edited) }, cookie, "PUT"),
      { id: trade.id },
    );
    expect(updated.status).toBe(200);

    const removed = await deleteTradeRoute(request(`/api/trades/${trade.id}`, undefined, cookie, "DELETE"), {
      id: trade.id,
    });
    expect(removed.status).toBe(200);

    const second = sample(crypto.randomUUID(), "imported");
    const batch = await batchRoute(
      request("/api/trades/batch", { trades: [{ id: second.id, ciphertext: encryptTrade(unlocked.dek, second) }] }, cookie),
    );
    expect(batch.status).toBe(201);

    const setup = await setupTotpRoute(request("/api/auth/totp/setup", {}, cookie));
    expect(setup.status).toBe(200);
    const { secret } = (await setup.json()) as { secret: string };
    const enabled = await enableTotpRoute(request("/api/auth/totp/enable", { code: codeAt(secret, Date.now()) }, cookie));
    expect(enabled.status).toBe(200);

    await logoutRoute(request("/api/auth/logout", {}, cookie));
    const loggedOut = await meRoute(request("/api/auth/me", undefined, cookie, "GET"));
    expect(loggedOut.status).toBe(401);

    const needsTotp = await loginRoute(request("/api/auth/login", { email, password }));
    expect(needsTotp.status).toBe(200);
    const challenge = (await needsTotp.json()) as { totpRequired: boolean; challengeToken: string };
    expect(challenge.totpRequired).toBe(true);
    const badCode = await totpRoute(request("/api/auth/totp", { challengeToken: challenge.challengeToken, code: "000000" }));
    expect(badCode.status).toBe(401);
    const goodCode = codeAt(secret, Date.now() + 30_000);
    const signedIn = await totpRoute(request("/api/auth/totp", { challengeToken: challenge.challengeToken, code: goodCode }));
    expect(signedIn.status).toBe(200);
    cookie = cookieHeader(signedIn);
    const replay = await totpRoute(request("/api/auth/totp", { challengeToken: challenge.challengeToken, code: goodCode }));
    expect(replay.status).toBe(401);

    const started = await recoverRoute(
      request("/api/auth/recover", { email, recoveryKey: formatRecoveryKey(created.recoveryKey) }),
    );
    expect(started.status).toBe(200);
    const startBody = (await started.json()) as { recoveryToken: string; vault: VaultRecord };
    const restored = unlockWithRecovery(startBody.vault, created.recoveryKey);
    expect(bytesToHex(restored.dek)).toBe(bytesToHex(created.unlocked.dek));
    const wrap = await rewrapPrivateKeys("a-new-passphrase", restored);
    const finished = await recoverRoute(
      request("/api/auth/recover", {
        recoveryToken: startBody.recoveryToken,
        newPassword: "a-new-passphrase",
        ...wrap,
      }),
    );
    expect(finished.status).toBe(200);
    const finishBody = (await finished.json()) as { vault: VaultRecord };
    const after = await unlockWithPassword(finishBody.vault, "a-new-passphrase");
    expect(timingSafeEqual(after.dek, created.unlocked.dek)).toBe(true);
    const listedAgain = await listTradesRoute(request("/api/trades", undefined, cookieHeader(finished), "GET"));
    const againBody = (await listedAgain.json()) as { trades: { ciphertext: string; id: string }[] };
    expect(decryptTrade(after.dek, second.id, againBody.trades.find((row) => row.id === second.id)!.ciphertext).notes).toBe(
      "imported",
    );

    const gone = await deleteAccountRoute(
      request("/api/auth/account", { password: "a-new-passphrase" }, cookieHeader(finished), "DELETE"),
    );
    expect(gone.status).toBe(200);
  });

  it("rate limits repeated password guesses", async () => {
    const email = "limit@lattix.test";
    const created = await createVault("another strong password");
    const signup = await signupRoute(
      request("/api/auth/signup", { email, password: "another strong password", vault: created.record }),
    );
    expect(signup.status).toBe(201);
    let last = 0;
    for (let attempt = 0; attempt < 9; attempt += 1) {
      const response = await loginRoute(request("/api/auth/login", { email, password: `wrong-password-${attempt}` }));
      last = response.status;
    }
    expect(last).toBe(429);
  });
});
