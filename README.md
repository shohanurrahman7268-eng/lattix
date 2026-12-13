# Lattix

Lattix is a trading journal for crypto, stocks, and forex. Trade rows are encrypted in the browser before they are stored. The server keeps ciphertext. Live coin prices come from the CoinGecko API through a server-side proxy, and only coin ids are sent for those lookups.

Owner: Shohanur Rahman.

The interface is English.

Live app: https://lattix-sepia.vercel.app

## Overview

Lattix is a trading journal and a non-custodial swap page. The journal is encrypted in the browser. The Trade page swaps on EVM mainnet through KyberSwap, on EVM testnets (Ethereum Sepolia, Base Sepolia, Arbitrum Sepolia), on Solana mainnet through Jupiter, and on Solana devnet with a native SOL wrap. Market pages and swap prices come from the CoinGecko API.

## How Solana is used

- **Wallet connect.** The Trade page looks for Phantom, Solflare, a Wallet Standard Solana wallet, or `window.solana`. If none is installed, it links to the Phantom and Solflare install pages instead of failing closed.
- **Solana mainnet.** Quotes come from Jupiter's public `GET /swap/v1/quote`. The signable transaction comes from `POST /swap/v1/swap`. Both calls go through `/api/solana/quote` and `/api/solana/swap`, so the browser never talks to Jupiter directly. The wallet signs. Lattix broadcasts the signed transaction to a public mainnet RPC. Pairs include SOL, USDC, JUP, BONK, WIF, and any other Solana mint.
- **Solana devnet.** The page reads the real devnet SOL balance, links to https://faucet.solana.com, and builds a real SOL ↔ WSOL wrap or unwrap. The wallet signs it. Solscan and Solana Explorer open on devnet (`?cluster=devnet`), so a judge can test on-chain without mainnet funds. Set the wallet to Devnet before approving.
- **Encrypted trade journal.** After a confirmed signature, one click encrypts a journal row tagged `Solana` or `Solana Devnet`. The notes include the Solscan link and the Solana Explorer link.

Lattix never holds SOL, tokens, or private keys. The journal vault stays ML-KEM-768 and AES-256-GCM. Solana signatures are ed25519, which is what the network requires, and they are not part of the vault.

## How the CoinGecko API is used

The key stays on the server (`COINGECKO_API_KEY`). The browser only calls Lattix routes.

| Lattix route | CoinGecko endpoint | What it powers |
| --- | --- | --- |
| `GET /api/market/ticker` | `/coins/markets` | Top-coin price ticker |
| `GET /api/market/markets` | `/coins/markets` | Paged market table, sparklines, 24h and 7d |
| `GET /api/market/markets?category=solana-ecosystem` | `/coins/markets?category=solana-ecosystem` | Solana ecosystem filter, including long-tail Solana tokens |
| `GET /api/market/solana` | `/coins/markets?ids=solana,usd-coin,jupiter-exchange-solana,bonk,dogwifcoin` | Spotlight prices and 24h changes for SOL, USDC, JUP, BONK, and WIF |
| `GET /api/solana/token?mint=` | `/coins/solana/contract/{mint}` | Long-tail mint metadata: name, image, price, 24h change, market cap |
| `GET /api/market/search` | `/coins/list` | Coin search |
| `GET /api/market/prices` | `/simple/price` | Marks for open trades |
| `GET /api/market/coin` | `/coins/markets?ids=` | One coin on the chart page |
| `GET /api/market/chart` | `/coins/{id}/market_chart` | 24h, 7d, 30d, 90d, and 1y charts |
| `GET /api/market/overview` | `/global` and `/search/trending` | Global stats and trending coins |

On the Solana trade card, those CoinGecko prices label the sell and buy tokens and the USD value of the quote. Jupiter still supplies the executable route. A mint CoinGecko does not list can still be quoted by Jupiter.

## New features built after December 1, 2026

These shipped after 1 December 2026:

- **EVM Testnet Mode.** The Trade page switches between mainnet and testnet. Testnet supports Ethereum Sepolia, Base Sepolia, and Arbitrum Sepolia, with a canonical WETH9 wrap and Uniswap V3 when a pool quotes. Confirmed fills save into the encrypted journal tagged Testnet. Mainnet KyberSwap is unchanged.
- **Solana mainnet trading.** Phantom, Solflare, or another Wallet Standard wallet. Live Jupiter quotes and signable swap transactions for SOL, USDC, JUP, BONK, WIF, and any other Solana mint.
- **Solana devnet trading.** Real devnet SOL balance, a link to the Solana faucet, and a signable SOL ↔ WSOL transaction with Solscan and Solana Explorer devnet links.
- **Solana CoinGecko intelligence.** A Solana ecosystem market list, a spotlight for SOL, USDC, JUP, BONK, and WIF, and CoinGecko metadata for long-tail mints on the Trade page.
- **Solana journal tags.** One-click encrypted log tagged Solana or Solana Devnet, with the explorer transaction links.

![Landing page with the live price ticker](docs/screenshots/ticker.png)

## Features

- Sign up and log in with Argon2id passwords, optional TOTP, httpOnly session cookies, CSRF checks, and database rate limits.
- Log crypto, stock, and forex trades: spot or futures, long or short, entry, exit, size, leverage, fees, stop, target, times, strategy, emotion, mistake, notes, and an optional screenshot.
- Open and closed trades. Closed trades get dollar P&L, percent return on margin, and R-multiple.
- Dashboard: total realized P&L, win rate, average win and loss, profit factor, max drawdown, equity curve, breakdowns by asset, strategy, and weekday, and a daily heatmap.
- CSV import and export. A CSV can be signed with ML-DSA-65 and checked again later.
- Live CoinGecko ticker for the top coins.
- Coin search while adding a crypto trade, and “use current price” to fill entry or exit.
- Live unrealized P&L for open crypto trades, kept separate from realized totals.
- Non-custodial mainnet swaps from your own MetaMask (or another injected EVM wallet) through the public KyberSwap aggregator. Lattix never holds funds or keys. The wallet signs with secp256k1, which is separate from the post-quantum journal vault.
- Testnet mode on the Trade page for Ethereum Sepolia, Base Sepolia, and Arbitrum Sepolia. ETH and WETH wrap 1:1 on the canonical WETH9 contract. Other pairs quote and swap through Uniswap V3 on that testnet when a pool returns a real amount. Confirmed fills can be saved into the encrypted journal and are tagged Testnet.
- Solana mainnet swaps through Jupiter, and Solana devnet SOL ↔ WSOL wraps, from Phantom, Solflare, or another Wallet Standard wallet. Confirmed signatures can be saved into the encrypted journal and are tagged Solana or Solana Devnet.
- Market page over the full CoinGecko list, plus a Solana ecosystem filter: 250 coins per page, global stats, trending coins, sparklines, and search across every listed coin. Click any coin for an interactive price chart (24h, 7d, 30d, 90d, 1y).

## Tech stack

- Next.js 15 (App Router) and React 19
- TypeScript
- Tailwind CSS 4
- Postgres through `pg` when `DATABASE_URL` is set. Supabase, Neon, and Vercel Postgres all work. Leave `DATABASE_URL` unset locally and the app uses embedded PGlite, so no Docker and no paid database.
- `@noble/post-quantum`, `@noble/ciphers`, `@noble/curves`, and `@noble/hashes` for ML-KEM-768, ML-DSA-65, X25519, AES-256-GCM, HKDF, and Argon2id
- CoinGecko REST API, called only from the server

## Security architecture

Signup creates, in the browser:

- a random 256-bit data key
- an ML-KEM-768 key pair (NIST FIPS 203) from `@noble/post-quantum`
- an X25519 key pair from `@noble/curves`
- an ML-DSA-65 signing key (NIST FIPS 204)

The data key encrypts each trade with AES-256-GCM. It is wrapped by a hybrid of ML-KEM-768 and X25519: HKDF-SHA-256 mixes both shared secrets, and the salt binds the ciphertext and the public keys. The private keys are then encrypted with AES-256-GCM under Argon2id (19 MiB, 2 iterations, parallelism 1) derived from the password. A 256-bit recovery key wraps the same secrets. The server stores SHA-256 of that key, not the key.

Lattix builds this hybrid itself (vault version 1). It does not use the interim hybrid presets shipped with `@noble/post-quantum`. Argon2id comes from `@noble/hashes` (RFC 9106). The noble libraries are published to be auditable. That is not a FIPS certificate for this application.

The password is still sent to the server over TLS so the server can store its own Argon2id hash and check logins. That hash is not the data key. Optional TOTP secrets are encrypted on the server with `SERVER_ENCRYPTION_KEY`, because the server has to verify codes. They are not inside the end-to-end vault.

Price lookups do not open the vault. The browser sends CoinGecko coin ids only. Size, entry, notes, and screenshots stay inside the ciphertext.

A longer account of what is quantum-resistant and what is not lives at `/security`. Nothing there claims the system is unbreakable.

Signed CSV exports use ML-DSA-65 over the CSV bytes, with context `lattix-export-v1`. The CSV itself is plaintext so a spreadsheet can open it.

### Post-quantum TLS on Vercel

Checked against Vercel’s documentation on 10 December 2026. Lattix does not terminate TLS.

**Incoming (browser to Vercel).** Vercel has offered the hybrid group `X25519MLKEM768` by default since 7 November 2025. Chrome 131+, Firefox 132+, and Safari 26+ negotiate it on their own. Older clients fall back to a classical group. Certificates are still classical. On 3 December 2026 Vercel said they use RSA-2048 and are moving to ECDSA P-384 as certificates renew. Publicly trusted post-quantum certificates were not generally available. Hybrid key agreement protects harvested traffic. It does not make the certificate quantum-safe.

**Outgoing (Vercel Functions to Postgres).** As of 9–10 December 2026 Vercel was rolling `X25519MLKEM768` out for managed Node.js and Python runtimes. Opt in with `VERCEL_ENABLE_PQC_TLS=1` and redeploy. Use Node.js 24 or newer. The database host has to support the same group. Trade rows on that hop are already ciphertext.

After you deploy, confirm the group with:

```bash
openssl s_client -groups X25519MLKEM768 -connect your-domain:443
```

Sources: [Vercel encryption docs](https://vercel.com/docs/cdn-security/encryption), [the November 2025 changelog](https://vercel.com/changelog/post-quantum-crypto), and [Vercel’s 3 December 2026 note](https://vercel.com/blog/vercels-response-to-the-nsa-guidance-on-post-quantum-cryptography).

## CoinGecko

The API key is read only on the server from `COINGECKO_API_KEY`. It is never written to the client, never committed, and never logged.

| Plan | Base URL | Header |
| --- | --- | --- |
| Pro (default) | `https://pro-api.coingecko.com/api/v3` | `x-cg-pro-api-key` |
| Demo (`COINGECKO_API_PLAN=demo`) | `https://api.coingecko.com/api/v3` | `x-cg-demo-api-key` |

The browser talks only to these routes:

- `GET /api/market/ticker` — top coins for the ticker
- `GET /api/market/markets?page=` — one page of 250 coins from `/coins/markets`, with sparkline and 24h/7d changes
- `GET /api/market/markets?category=solana-ecosystem` — Solana ecosystem markets, including long-tail tokens, from the same `/coins/markets` endpoint
- `GET /api/market/solana` — SOL, USDC, JUP, BONK, and WIF from `/coins/markets?ids=`
- `GET /api/solana/token?mint=` — `/coins/solana/contract/{mint}` for a long-tail mint, plus the mint decimals from Solana
- `GET /api/market/search?q=` — search over `/coins/list`
- `GET /api/market/prices?ids=` — marks for open trades, ids only
- `GET /api/market/coin?id=` — one coin, used on the chart page
- `GET /api/market/chart?id=&days=` — `/coins/{id}/market_chart` for 1, 7, 30, 90, or 365 days. Short ranges are cached for 60 seconds; 30d and longer for 5 minutes.
- `GET /api/market/overview` — `/global` and `/search/trending`

Solana swaps do not need another API key. Jupiter's public quote and swap API and the public Solana RPC are called from the server (`/api/solana/quote`, `/api/solana/swap`, `/api/solana/rpc`) so the page content security policy can stay `connect-src 'self'`.

Quotes, pages, and prices are cached for about 60 seconds. The full coin list is cached for about 24 hours. If a refresh fails, the last cached value is served. If the key is missing or CoinGecko errors and nothing is cached, the routes return `available: false` and the journal keeps working. Market routes are rate-limited per IP.

![Market page in English, with the full coin table](docs/screenshots/market.png)

![Bitcoin price chart, 30-day range](docs/screenshots/coin-chart.png)

![Search across the full CoinGecko list](docs/screenshots/market-search.png)

![Live unrealized P&L for open crypto trades](docs/screenshots/open-pnl.png)

![The same live mark on the trade list](docs/screenshots/trades-live.png)

## Testnet mode

The Trade page has a Mainnet / Testnet switch. Mainnet is the KyberSwap flow and is unchanged.

Testnet mode shows a banner for the whole time it is on, so a testnet fill is not mistaken for a mainnet trade. The networks are:

| Network | Chain id | Explorer | ETH faucet |
| --- | --- | --- | --- |
| Ethereum Sepolia | 11155111 | [sepolia.etherscan.io](https://sepolia.etherscan.io) | [Google Cloud faucet](https://cloud.google.com/application/web3/faucet/ethereum/sepolia) |
| Base Sepolia | 84532 | [sepolia.basescan.org](https://sepolia.basescan.org) | [Coinbase faucet](https://portal.cdp.coinbase.com/products/faucet) |
| Arbitrum Sepolia | 421614 | [sepolia.arbiscan.io](https://sepolia.arbiscan.io) | [Alchemy faucet](https://www.alchemy.com/faucets/arbitrum-sepolia) |

Circle's [USDC faucet](https://faucet.circle.com/) covers testnet USDC on these three networks.

ETH to WETH calls `deposit` or `withdraw` on the canonical WETH9 contract for that chain. Other pairs, including ETH/USDC, are quoted with Uniswap V3 QuoterV2 across the 0.01%, 0.05%, 0.3%, and 1% fee tiers. The best non-zero amount is the quote. If every tier reverts, the page says so and does not invent a route. The browser asks `/api/testnet/rpc` to read the public RPC, because the content security policy only allows connections to this site. The wallet still signs the SwapRouter02 transaction. The journal button appears only after a mined success (`status` 1) and writes a normal encrypted trade with strategy `Testnet`. The trade list can filter on that tag.

A testnet transaction hash is whatever the wallet returns. Lattix does not fabricate one.

## P&L

Size is the position quantity in the base asset. Notional is entry times size. Margin is notional divided by leverage.

- Long: `(exit - entry) * size - fees`
- Short: `(entry - exit) * size - fees`
- Percent: P&L divided by margin
- R: P&L divided by `|entry - stop| * size`

Open trades are excluded from realized dashboard totals. Unrealized P&L uses the same formula with the CoinGecko mark as the exit, and is shown on its own.

## Setup and running locally

Node.js 20 or newer.

```bash
npm install
npm run setup
npm run dev
```

`npm run setup` writes `.env` with a fresh `SERVER_ENCRYPTION_KEY` when that file does not exist. Put the CoinGecko key in the same file. Do not commit `.env`.

Solana mainnet quotes and devnet balance reads work without an extra key. Signing a swap needs Phantom, Solflare, or another Solana wallet in the browser. Devnet SOL comes from https://faucet.solana.com.

```bash
npm test
npm run typecheck
npm run build
npm start
```

`npm start` still uses PGlite when `DATABASE_URL` is unset. Vercel refuses to boot without `DATABASE_URL`.

## Environment variables

| Name | Required | Purpose |
| --- | --- | --- |
| `SERVER_ENCRYPTION_KEY` | Always | 32 random bytes, base64. Encrypts TOTP secrets at rest. It does not encrypt the journal. |
| `DATABASE_URL` | On Vercel | Postgres connection string. Supabase, Neon, and any other Postgres work. Leave unset locally to use PGlite. |
| `DATABASE_SSL_CA` | No | PEM of the database CA. Set this on Vercel when Supabase reports `self-signed certificate in certificate chain`. The app verifies the server with this CA (`rejectUnauthorized: true`) and drops `sslmode`, `sslrootcert`, `sslcert`, `sslkey`, and `uselibpqcompat` from the URL so they do not override it. Newlines may be written as `\n`. |
| `DATABASE_DRIVER` | No | `postgres` or `pglite`. Default: `postgres` when `DATABASE_URL` is set, otherwise `pglite`. |
| `PGLITE_DATA_DIR` | No | Local PGlite directory. Default `.data/pglite`. Use `memory` for a throwaway database. |
| `COINGECKO_API_KEY` | For live prices | Server-only CoinGecko key. Empty means the ticker and market page say prices are unavailable. |
| `COINGECKO_API_PLAN` | No | Set to `demo` for a demo key. Anything else, including unset, uses the Pro host. |
| `VERCEL_ENABLE_PQC_TLS` | No | Set to `1` on Vercel and redeploy to opt into hybrid post-quantum TLS for outgoing function connections. |

Generate the server key:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Supabase or Neon example:

```text
postgresql://USER:PASSWORD@HOST/DATABASE?sslmode=require
```

Tables are created on first use (`CREATE TABLE IF NOT EXISTS`). There is no separate migration command.

## Deploy on Vercel

1. Import this repository. The default branch is `main`.
2. Set the Node.js version to 24.x so outgoing post-quantum TLS is available.
3. Set `SERVER_ENCRYPTION_KEY`, `DATABASE_URL`, and `COINGECKO_API_KEY`.
4. Set `COINGECKO_API_PLAN=demo` only if the key is a demo key.
5. Optionally set `VERCEL_ENABLE_PQC_TLS=1`.
6. Deploy. Framework preset: Next.js. Build command: `npm run build`.

The app is a Node.js runtime, not Edge. Argon2id, PGlite, and `pg` need Node.

## Limits worth knowing

- The host that serves the JavaScript can replace it and steal keys. A strict Content-Security-Policy and the absence of third-party scripts reduce that. They do not remove the trust in code delivery.
- After unlock, the data key and ML-DSA secret are kept in `sessionStorage`.
- The server sees email, timestamps, ciphertext size, and the coin ids you ask it to price.
- The recovery key resets the password and bypasses TOTP. During that reset the key is sent to the server once.
- Losing both the password and the recovery key means the journal cannot be opened.
- CoinGecko pages are cached for about a minute. A brand-new listing can take up to a day to appear in search, because `/coins/list` is cached for 24 hours.
