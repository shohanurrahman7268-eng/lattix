"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { MarketingShell } from "@/components/shell";
import { api } from "@/lib/client/api";
import { useSession } from "@/lib/client/session";
import { unlockWithPassword, type VaultRecord } from "@/lib/crypto/vault";
import { useI18n, useTitle } from "@/lib/i18n";
import type { Account } from "@/lib/client/session";

export default function LoginPage() {
  const { copy } = useI18n();
  const { status, adopt } = useSession();
  const router = useRouter();
  useTitle(copy.nav.login);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [challenge, setChallenge] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (status === "unlocked") router.replace("/dashboard");
    if (status === "locked") router.replace("/unlock");
  }, [router, status]);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (!challenge) {
        const result = await api<
          | { totpRequired: true; challengeToken: string }
          | { totpRequired: false; user: Account; vault: VaultRecord }
        >("/api/auth/login", { body: { email, password } });
        if (result.totpRequired) {
          setChallenge(result.challengeToken);
          return;
        }
        const secrets = await unlockWithPassword(result.vault, password);
        adopt(result.user, result.vault, secrets);
      } else {
        const result = await api<{ user: Account; vault: VaultRecord }>("/api/auth/totp", {
          body: { challengeToken: challenge, code },
        });
        const secrets = await unlockWithPassword(result.vault, password);
        adopt(result.user, result.vault, secrets);
      }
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
        <h1 className="font-display text-4xl">{copy.nav.login}</h1>
        <form onSubmit={onSubmit} className="card mt-6 grid gap-4">
          {!challenge ? (
            <>
              <Field id="email" label={copy.auth.email} type="email" value={email} onChange={setEmail} autoComplete="username" />
              <Field id="password" label={copy.auth.password} type="password" value={password} onChange={setPassword} autoComplete="current-password" />
            </>
          ) : (
            <>
              <p className="text-base text-muted">{copy.auth.totpHint}</p>
              <Field id="code" label={copy.auth.code} value={code} onChange={setCode} autoComplete="one-time-code" inputMode="numeric" />
            </>
          )}
          {error ? <p className="alert">{error}</p> : null}
          <button className="btn btn-primary" disabled={busy} type="submit">
            {busy ? copy.auth.working : copy.auth.enter}
          </button>
          <p className="text-base text-muted">
            <Link href="/recover">{copy.auth.forgot}</Link>
          </p>
        </form>
      </main>
    </MarketingShell>
  );
}

function Field({
  id,
  label,
  value,
  onChange,
  type = "text",
  autoComplete,
  inputMode,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  autoComplete?: string;
  inputMode?: "numeric" | "text" | "email";
}) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} type={type} value={value} autoComplete={autoComplete} inputMode={inputMode} onChange={(event) => onChange(event.target.value)} required />
    </div>
  );
}
