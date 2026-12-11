"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, downloadFile } from "@/lib/client/api";
import { useJournal } from "@/lib/client/journal";
import { useSession } from "@/lib/client/session";
import { signCsvExport, verifyCsvExport, type SignedExport } from "@/lib/crypto/sign-export";
import { rewrapPrivateKeys, rotateRecovery, unlockWithPassword, formatRecoveryKey } from "@/lib/crypto/vault";
import { useI18n, useTitle } from "@/lib/i18n";
import { tradesToCsv } from "@/lib/trades/csv";

export default function SettingsPage() {
  const { copy } = useI18n();
  const { user, vault, refresh, logout, dsaSecretKey, dsaPublicKey } = useSession();
  const { trades } = useJournal();
  const router = useRouter();
  useTitle(copy.settings.title);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [uri, setUri] = useState("");
  const [qr, setQr] = useState("");
  const [manual, setManual] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [nextPassword, setNextPassword] = useState("");
  const [rotatePassword, setRotatePassword] = useState("");
  const [recovery, setRecovery] = useState("");
  const [verifyText, setVerifyText] = useState("");

  async function setupTotp() {
    setError("");
    const result = await api<{ uri: string; secret: string }>("/api/auth/totp/setup", { body: {} });
    setUri(result.uri);
    setManual(result.secret);
    const QR = await import("qrcode");
    setQr(await QR.toDataURL(result.uri, { margin: 1, width: 220, color: { dark: "#f4f7fb", light: "#11161f" } }));
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <h1 className="font-display text-4xl">{copy.settings.title}</h1>
      {error ? <p className="alert">{error}</p> : null}
      {notice ? <p className="ok-banner">{notice}</p> : null}

      <section className="card">
        <h2 className="font-display text-2xl">{copy.settings.account}</h2>
        <p className="mt-2 text-muted">{user?.email}</p>
      </section>

      <section className="card">
        <h2 className="font-display text-2xl">{copy.settings.totpTitle}</h2>
        <p className="mt-2 leading-7 text-muted">{copy.settings.totpBody}</p>
        <p className="mt-3">{user?.totpEnabled ? copy.settings.totpOn : copy.settings.totpOff}</p>
        {!user?.totpEnabled ? (
          <div className="mt-4 grid gap-3">
            <button type="button" className="btn btn-ghost w-fit" onClick={() => void setupTotp().catch((err: unknown) => setError(message(err)))}>
              {copy.settings.setup}
            </button>
            {qr ? (
              <>
                {/* QR is a data URL generated in the browser from the otpauth URI. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={qr} alt="" width={220} height={220} className="rounded-xl" />
                <p className="text-base text-muted">{copy.settings.manual}</p>
                <p className="mono break-all text-base">{manual}</p>
                <p className="sr-only">{uri}</p>
                <div className="field max-w-xs">
                  <label htmlFor="code">{copy.auth.code}</label>
                  <input id="code" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(event) => setCode(event.target.value)} />
                </div>
                <button
                  type="button"
                  className="btn btn-primary w-fit"
                  onClick={() => {
                    void api("/api/auth/totp/enable", { body: { code } })
                      .then(() => refresh())
                      .then(() => setNotice(copy.settings.totpOn))
                      .catch((err: unknown) => setError(message(err)));
                  }}
                >
                  {copy.settings.enable}
                </button>
              </>
            ) : null}
          </div>
        ) : (
          <form
            className="mt-4 grid max-w-md gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void api("/api/auth/totp/disable", { body: { password, code } })
                .then(() => refresh())
                .then(() => setNotice(copy.settings.totpOff))
                .catch((err: unknown) => setError(message(err)));
            }}
          >
            <PasswordField id="totp-password" label={copy.auth.password} value={password} onChange={setPassword} />
            <div className="field">
              <label htmlFor="disable-code">{copy.auth.code}</label>
              <input id="disable-code" inputMode="numeric" value={code} onChange={(event) => setCode(event.target.value)} required />
            </div>
            <button className="btn btn-danger w-fit" type="submit">
              {copy.settings.disable}
            </button>
          </form>
        )}
      </section>

      <section className="card">
        <h2 className="font-display text-2xl">{copy.settings.passwordTitle}</h2>
        <p className="mt-2 leading-7 text-muted">{copy.settings.passwordBody}</p>
        <form
          className="mt-4 grid max-w-md gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (!vault) return;
            if (nextPassword.length < 12) {
              setError(copy.auth.short);
              return;
            }
            void (async () => {
              const secrets = await unlockWithPassword(vault, password);
              const wrap = await rewrapPrivateKeys(nextPassword, secrets);
              await api("/api/auth/password", { body: { currentPassword: password, newPassword: nextPassword, ...wrap } });
              await refresh();
              setNotice(copy.settings.passwordTitle);
              setPassword("");
              setNextPassword("");
            })().catch((err: unknown) => setError(message(err)));
          }}
        >
          <PasswordField id="current" label={copy.auth.current} value={password} onChange={setPassword} />
          <PasswordField id="next" label={copy.auth.next} value={nextPassword} onChange={setNextPassword} autoComplete="new-password" />
          <button className="btn btn-primary w-fit" type="submit">
            {copy.settings.change}
          </button>
        </form>
      </section>

      <section className="card">
        <h2 className="font-display text-2xl">{copy.settings.recoveryTitle}</h2>
        <p className="mt-2 leading-7 text-muted">{copy.settings.recoveryBody}</p>
        {recovery ? <p className="mono mt-4 break-all rounded-xl bg-ink p-4 text-gold">{recovery}</p> : null}
        <div className="mt-4 max-w-md">
          <PasswordField id="rotate-password" label={copy.auth.current} value={rotatePassword} onChange={setRotatePassword} />
        </div>
        <button
          type="button"
          className="btn btn-ghost mt-4"
          onClick={() => {
            if (!vault || !rotatePassword) {
              setError(copy.auth.current);
              return;
            }
            void (async () => {
              const secrets = await unlockWithPassword(vault, rotatePassword);
              const rotated = rotateRecovery(secrets);
              await api("/api/vault", {
                method: "PUT",
                body: {
                  currentPassword: rotatePassword,
                  recoveryEnvelope: rotated.recoveryEnvelope,
                  recoveryVerifier: rotated.recoveryVerifier,
                },
              });
              await refresh();
              setRecovery(formatRecoveryKey(rotated.recoveryKey));
            })().catch((err: unknown) => setError(message(err)));
          }}
        >
          {copy.settings.rotate}
        </button>
      </section>

      <section className="card">
        <h2 className="font-display text-2xl">{copy.settings.exportTitle}</h2>
        <p className="mt-2 leading-7 text-muted">{copy.settings.exportBody}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className="btn btn-ghost" onClick={() => downloadFile("lattix-trades.csv", tradesToCsv(trades), "text/csv")}>
            {copy.csv.export}
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              if (!dsaSecretKey || !dsaPublicKey) return;
              const signed = signCsvExport(tradesToCsv(trades).replace(/^\uFEFF/, ""), dsaSecretKey, dsaPublicKey);
              downloadFile("lattix-trades.lattix.json", JSON.stringify(signed, null, 2), "application/json");
            }}
          >
            {copy.csv.signed}
          </button>
        </div>
        <div className="field mt-4">
          <label htmlFor="verify">{copy.csv.verify}</label>
          <input
            id="verify"
            type="file"
            accept="application/json,.json"
            onChange={async (event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              try {
                const bundle = JSON.parse(await file.text()) as SignedExport;
                const result = verifyCsvExport(bundle);
                const same = vault && bundle.publicKey === vault.dsaPublicKey;
                setVerifyText(result.valid ? `${copy.csv.valid} ${same ? copy.csv.sameKey : copy.csv.otherKey}` : result.reason || copy.csv.invalid);
              } catch {
                setVerifyText(copy.csv.invalid);
              }
            }}
          />
        </div>
        {verifyText ? <p className="mt-3 text-base">{verifyText}</p> : null}
      </section>

      <section className="card">
        <h2 className="font-display text-2xl">{copy.settings.deleteTitle}</h2>
        <p className="mt-2 leading-7 text-muted">{copy.settings.deleteBody}</p>
        <form
          className="mt-4 grid max-w-md gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void api("/api/auth/account", { method: "DELETE", body: { password } })
              .then(() => logout())
              .then(() => router.push("/"))
              .catch((err: unknown) => setError(message(err)));
          }}
        >
          <PasswordField id="delete-password" label={copy.auth.password} value={password} onChange={setPassword} />
          <button className="btn btn-danger w-fit" type="submit">
            {copy.settings.delete}
          </button>
        </form>
      </section>
    </div>
  );
}

function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete = "current-password",
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete?: string;
}) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} type="password" autoComplete={autoComplete} value={value} onChange={(event) => onChange(event.target.value)} required />
    </div>
  );
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong.";
}
