"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useSession } from "@/lib/client/session";
import { useI18n, useTitle } from "@/lib/i18n";

export default function UnlockPage() {
  const { copy } = useI18n();
  const { unlock } = useSession();
  const router = useRouter();
  useTitle(copy.unlock.title);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await unlock(password);
      router.push("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : copy.common.error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-md">
      <h1 className="font-display text-4xl">{copy.unlock.title}</h1>
      <p className="mt-3 leading-7 text-muted">{copy.unlock.body}</p>
      <form onSubmit={onSubmit} className="card mt-6 grid gap-4">
        <div className="field">
          <label htmlFor="password">{copy.auth.password}</label>
          <input id="password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
        </div>
        {error ? <p className="alert">{error}</p> : null}
        <button className="btn btn-primary" disabled={busy} type="submit">
          {busy ? copy.auth.working : copy.unlock.cta}
        </button>
      </form>
    </main>
  );
}
