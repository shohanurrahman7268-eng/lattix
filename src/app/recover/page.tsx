"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { MarketingShell } from "@/components/shell";
import { api } from "@/lib/client/api";
import { useSession, type Account } from "@/lib/client/session";
import { parseRecoveryKey, rewrapPrivateKeys, unlockWithRecovery, type VaultRecord } from "@/lib/crypto/vault";
import { useI18n, useTitle } from "@/lib/i18n";

export default function RecoverPage() {
  const { copy } = useI18n();
  const { adopt } = useSession();
  const router = useRouter();
  useTitle(copy.nav.recover);
  const [email, setEmail] = useState("");
  const [recoveryKey, setRecoveryKey] = useState("");
  const [password, setPassword] = useState("");
  const [token, setToken] = useState("");
  const [vault, setVault] = useState<VaultRecord | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function start(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      parseRecoveryKey(recoveryKey);
      const result = await api<{ recoveryToken: string; vault: VaultRecord }>("/api/auth/recover", {
        body: { email, recoveryKey },
      });
      setToken(result.recoveryToken);
      setVault(result.vault);
    } catch (err) {
      setError(err instanceof Error ? err.message : copy.common.error);
    } finally {
      setBusy(false);
    }
  }

  async function finish(event: React.FormEvent) {
    event.preventDefault();
    if (!vault) return;
    if (password.length < 12) {
      setError(copy.auth.short);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const secrets = unlockWithRecovery(vault, parseRecoveryKey(recoveryKey));
      const wrap = await rewrapPrivateKeys(password, secrets);
      const result = await api<{ user: Account; vault: VaultRecord }>("/api/auth/recover", {
        body: { recoveryToken: token, newPassword: password, ...wrap },
      });
      adopt(result.user, result.vault, secrets);
      router.push("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : copy.common.error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <MarketingShell>
      <main className="mx-auto max-w-md px-4 pb-20">
        <h1 className="font-display text-4xl">{copy.auth.recoverTitle}</h1>
        <p className="mt-3 leading-7 text-muted">{copy.auth.recoverBody}</p>
        {!token ? (
          <form onSubmit={start} className="card mt-6 grid gap-4">
            <div className="field">
              <label htmlFor="email">{copy.auth.email}</label>
              <input id="email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
            </div>
            <div className="field">
              <label htmlFor="key">{copy.nav.recover}</label>
              <textarea id="key" value={recoveryKey} onChange={(event) => setRecoveryKey(event.target.value)} required />
            </div>
            {error ? <p className="alert">{error}</p> : null}
            <button className="btn btn-primary" disabled={busy} type="submit">
              {busy ? copy.auth.working : copy.auth.recoverCta}
            </button>
          </form>
        ) : (
          <form onSubmit={finish} className="card mt-6 grid gap-4">
            <div className="field">
              <label htmlFor="password">{copy.auth.next}</label>
              <input id="password" type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
            </div>
            {error ? <p className="alert">{error}</p> : null}
            <button className="btn btn-primary" disabled={busy} type="submit">
              {busy ? copy.auth.sealing : copy.auth.finishCta}
            </button>
          </form>
        )}
      </main>
    </MarketingShell>
  );
}
