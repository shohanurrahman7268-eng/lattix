# Lattix

Lattix is a trading journal for crypto, stocks, and forex. Trade rows are encrypted in the browser before they are stored. The server keeps ciphertext.

Owner: Shohanur Rahman.

The interface is English, with a Bengali toggle.

## What the cryptography actually does

Signup creates, in the browser:

- a random 256-bit data key
- an ML-KEM-768 key pair (NIST FIPS 203) from `@noble/post-quantum`
- an X25519 key pair from `@noble/curves`
- an ML-DSA-65 signing key (NIST FIPS 204)

The data key encrypts each trade with AES-256-GCM. It is wrapped by a hybrid of ML-KEM-768 and X25519: HKDF-SHA-256 mixes both shared secrets, and the salt binds the ciphertext and the public keys. The private keys are then encrypted with AES-256-GCM under Argon2id (19 MiB, 2 iterations, parallelism 1) derived from the password. A 256-bit recovery key wraps the same secrets. The server stores SHA-256 of that key, not the key.

Lattix builds this hybrid itself (vault version 1). It does not use the interim hybrid presets shipped with `@noble/post-quantum`. Argon2id comes from `@noble/hashes` (RFC 9106). The noble libraries are published to be auditable. That is not a FIPS certificate for this application.

The password is still sent to the server over TLS so the server can store its own Argon2id hash and check logins. That hash is not the data key. Optional TOTP secrets are encrypted on the server with `SERVER_ENCRYPTION_KEY`, because the server has to verify codes. They are not inside the end-to-end vault.

A longer, plain-language account of what is quantum-resistant and what is not lives at `/security` in the app. Nothing in that page claims the system is unbreakable.

Signed CSV exports use ML-DSA-65 over the CSV bytes, with context `lattix-export-v1`. The CSV itself is plaintext so a spreadsheet can open it.

## Post-quantum TLS on Vercel

Checked against Vercel's documentation on 10 December 2026. Lattix does not terminate TLS. There is no deployed Lattix hostname in this repository, so this is not a handshake captured against this app.

**Incoming (browser to Vercel).** Vercel has offered the hybrid group `X25519MLKEM768` by default since 7 November 2025. Chrome 131+, Firefox 132+, and Safari 26+ negotiate it on their own. A later break of X25519 is not enough to decrypt traffic recorded under that group; ML-KEM-768 would have to fall as well. Older clients fall back to a classical group.

Certificates are still classical. On 3 December 2026 Vercel said those certificates use RSA-2048 and are moving to ECDSA P-384 as they renew. Publicly trusted post-quantum certificates were not generally available; Vercel expected them around 2027. Hybrid key agreement protects harvested traffic. It does not make the certificate quantum-safe.

**Outgoing (Vercel Functions to Postgres).** As of 9–10 December 2026 Vercel was rolling `X25519MLKEM768` out for managed Node.js and Python runtimes. Opt in with `VERCEL_ENABLE_PQC_TLS=1` and redeploy. Use Node.js 24 or newer in the project settings. The database host has to support the same group. This project does not control Neon. Trade rows on that connection are already ciphertext. Password hashes, vault wraps, and server-encrypted TOTP secrets are not.

After you deploy, confirm the group in the browser, or:

```bash
openssl s_client -groups X25519MLKEM768 -connect your-domain:443
```

Sources:

- https://vercel.com/docs/cdn-security/encryption
- https://vercel.com/changelog/post-quantum-crypto
- https://vercel.com/blog/vercels-response-to-the-nsa-guidance-on-post-quantum-cryptography

## P&L

Size is the position quantity in the base asset. Notional is entry times size. Margin is notional divided by leverage.

- Long: `(exit - entry) * size - fees`
- Short: `(entry - exit) * size - fees`
- Percent: P&L divided by margin
- R: P&L divided by `|entry - stop| * size`

Open trades (no exit, or no close time) are excluded from dashboard totals.

## Local setup

Node.js 20 or newer. No Docker and no paid database: if `DATABASE_URL` is unset, the app uses embedded PGlite under `.data/pglite`.

```bash
npm install
npm run setup
npm run dev
```

`npm run setup` writes `.env` with a fresh `SERVER_ENCRYPTION_KEY` when that file does not exist. Do not commit `.env`.

```bash
npm test
npm run typecheck
npm run build
npm start
```

`npm start` is a production build. It still uses PGlite when `DATABASE_URL` is unset. Vercel refuses to boot without `DATABASE_URL`.

## Environment variables

| Name | Required | Purpose |
| --- | --- | --- |
| `SERVER_ENCRYPTION_KEY` | Always | 32 random bytes, base64. Encrypts TOTP secrets at rest. It does not encrypt the journal. |
| `DATABASE_URL` | On Vercel | Postgres connection string (Neon, Vercel Postgres, or any Postgres). Leave unset locally to use PGlite. |
| `DATABASE_DRIVER` | No | `postgres` or `pglite`. Default: `postgres` when `DATABASE_URL` is set, otherwise `pglite`. |
| `PGLITE_DATA_DIR` | No | Local PGlite directory. Default `.data/pglite`. Use `memory` for a throwaway database. |
| `VERCEL_ENABLE_PQC_TLS` | No | Set to `1` on Vercel and redeploy to opt into hybrid post-quantum TLS for outgoing function connections. |

Generate the server key:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Neon pooled example:

```text
postgresql://USER:PASSWORD@ep-example-pooler.region.aws.neon.tech/neondb?sslmode=require
```

Tables are created on first use (`CREATE TABLE IF NOT EXISTS`). There is no separate migration command.

## Deploy on Vercel

1. Import this repository.
2. Set the Node.js version to 24.x so outgoing post-quantum TLS is available.
3. Set `SERVER_ENCRYPTION_KEY` and `DATABASE_URL`.
4. Optionally set `VERCEL_ENABLE_PQC_TLS=1`.
5. Deploy. Framework preset: Next.js. Build command: `npm run build`.

The app is a Node.js runtime, not Edge. Argon2id, PGlite, and `pg` need Node.

## Limits worth knowing

- The host that serves the JavaScript can replace it and steal keys. A strict Content-Security-Policy and the absence of third-party scripts reduce that. They do not remove the trust in code delivery.
- After unlock, the data key and ML-DSA secret are kept in `sessionStorage`.
- The server sees email, timestamps, and ciphertext size.
- The recovery key resets the password and bypasses TOTP. During that reset the key is sent to the server once.
- Losing both the password and the recovery key means the journal cannot be opened.
