"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { MarketingShell } from "@/components/shell";
import { api, downloadFile } from "@/lib/client/api";
import { useSession, type Account } from "@/lib/client/session";
import { createVault, formatRecoveryKey, type UnlockedSecrets, type VaultRecord } from "@/lib/crypto/vault";
import { useI18n, useTitle } from "@/lib/i18n";

export default function SignupPage() {
  const { copy } = useI18n();
  const { adopt } = useSession();
  const router = useRouter();
  useTitle(copy.nav.signup);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [recovery, setRecovery] = useState("");
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (password.length < 12) {
      setError(copy.auth.short);
      return;
    }
    if (password !== confirm) {
      setError(copy.auth.mismatch);
      return;
    }
    setBusy(true);
    try {
      const created = await createVault(password);
      const result = await api<{ user: Account; vault: VaultRecord }>("/api/auth/signup", {
        body: { email, password, vault: created.record },
      });
      adopt(result.user, result.vault, created.unlocked satisfies UnlockedSecrets);
      setRecovery(formatRecoveryKey(created.recoveryKey));
    } catch (err) {
      setError(err instanceof Error ? err.message : copy.common.error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <MarketingShell>
      <main className="mx-auto max-w-md px-4 pb-20">
        <h1 className="font-display text-4xl">{copy.nav.signup}</h1>
        {!recovery ? (
          <form onSubmit={onSubmit} className="card mt-6 grid gap-4">
            <div className="field">
              <label htmlFor="email">{copy.auth.email}</label>
              <input id="email" type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required />
            </div>
            <div className="field">
              <label htmlFor="password">{copy.auth.password}</label>
              <input id="password" type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
            </div>
            <div className="field">
              <label htmlFor="confirm">{copy.auth.confirm}</label>
              <input id="confirm" type="password" autoComplete="new-password" value={confirm} onChange={(event) => setConfirm(event.target.value)} required />
            </div>
            {error ? <p className="alert">{error}</p> : null}
            <button className="btn btn-primary" disabled={busy} type="submit">
              {busy ? copy.auth.sealing : copy.auth.create}
            </button>
            <p className="text-base text-muted">
              {copy.auth.have} <Link href="/login">{copy.nav.login}</Link>
            </p>
          </form>
        ) : (
          <section className="card mt-6">
            <h2 className="font-display text-2xl">{copy.auth.recoveryTitle}</h2>
            <p className="mt-3 leading-7 text-muted">{copy.auth.recoveryBody}</p>
            <p className="mono mt-4 break-all rounded-xl bg-ink p-4 text-base text-gold">{recovery}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  void navigator.clipboard.writeText(recovery);
                  setCopied(true);
                }}
              >
                {copied ? copy.auth.copied : copy.auth.copy}
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => downloadFile("lattix-recovery-key.txt", `Lattix recovery key\n${email}\n\n${recovery}\n`, "text/plain")}
              >
                {copy.auth.download}
              </button>
            </div>
            <label className="mt-4 flex items-start gap-2 text-base">
              <input type="checkbox" checked={saved} onChange={(event) => setSaved(event.target.checked)} />
              {copy.auth.saved}
            </label>
            <button className="btn btn-primary mt-4" type="button" disabled={!saved} onClick={() => router.push("/settings")}>
              {copy.auth.continue}
            </button>
          </section>
        )}
      </main>
    </MarketingShell>
  );
}
