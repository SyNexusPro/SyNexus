# SyNexus Full API Integration & System Verification Report

- Generated: 2026-12-10T03:31:00.523117+00:00
- Active project: `/Users/chrisdebates/SyNexus` (Vercel `synexus` → www.synexus.pro)
- Live trading: **disabled** (`ALEXIS_LIVE_TRADING_ENABLED=false`, `TITAN_GATEWAY_LIVE_ENABLED=false`, `VITE_TRADING_ENABLED=false`; Olympus hard-off)
- No production deploy performed; no files deleted; secrets not printed

## 1. Environment synchronization
- Pulled Vercel production → `.env.vercel.sync` (**49** secrets undownloadable as `[SENSITIVE]`)
- Mapped owner aliases → canonical backend names:
  - `ALCHEMY_AUTH_TOKEN` → `ALCHEMY_NOTIFY_AUTH_TOKEN`
  - `ALCHEMY_ETH_SIGNING_KEY` → `ALCHEMY_WEBHOOK_SIGNING_KEY_ETH_MAINNET`
  - `ALCHEMY_SOL_SIGNING_KEY` → `ALCHEMY_WEBHOOK_SIGNING_KEY_SOLANA_MAINNET`
- Deduped duplicate assignments (`ALCHEMY_API_KEY`, `ALCHEMY_ETH_RPC_URL`, `ALCHEMY_WEBHOOK_SIGNING_KEY`)
- Code also accepts aliases at runtime in `lib/server/alchemy/webhooks/config.ts`
- Local keys: 111 | Vercel pull keys: 90

### Still missing locally (empty / absent) — paste required
- `NANSEN_API_KEY`
- `FLUX_RPC_URL`
- `FLUX_SHIELD_KEY`
- `Gemini_API_Key`
- `GEMINI_API_KEY`
- `COINGECKO_API_KEY`
- `RUGCHECK_API_KEY`
- `GOPLUS_APP_KEY`
- `CRON_SECRET`
- `VAPID_PRIVATE_KEY`
- `ELEVENLABS_API_KEY`
- `ALCHEMY_ADDRESS_WEBHOOK_ID_ETH_MAINNET`
- `ALCHEMY_ADDRESS_WEBHOOK_ID_BNB_MAINNET`
- `ALCHEMY_ADDRESS_WEBHOOK_ID_SOLANA_MAINNET`
- `ALCHEMY_WEBHOOK_SIGNING_KEY_BNB_MAINNET`

## 2. Alchemy webhooks (active: ETH, BNB, Solana)
- Endpoint: `https://www.synexus.pro/api/alchemy/webhook`
- Signature verification: HMAC-SHA256 (`x-alchemy-signature`); invalid → 401
- Duplicate event processing: store dedupe keys (unit tested)
- Unit tests: **11/11 PASS** (signature, isolation, member monitor, receive)
| Network | RPC | Signing key | Auth token | Webhook ID | Status |
|---|---|---|---|---|---|
| Ethereum Mainnet | SET | SET | SET | EMPTY | PARTIAL — need webhook ID |
| BNB Smart Chain | SET | SET(shared fallback) | SET | EMPTY | PARTIAL — need webhook ID |
| Solana Mainnet | SET | SET | SET | EMPTY | PARTIAL — need webhook ID |

**Blocker:** `ALCHEMY_ADDRESS_WEBHOOK_ID_{ETH,BNB,SOLANA}_MAINNET` are empty. Without webhook IDs, Notify API cannot register member wallets onto Alchemy. Signing keys + auth token are present for ETH/Solana; BNB uses shared signing key fallback.

Other Alchemy RPCs (Base, Polygon, Arbitrum, Avalanche, Bitcoin, etc.) remain available for intelligence; additional webhooks deferred.

## 3. Automatic wallet monitoring
- ConnectWallet auto-calls `/api/alchemy/member-monitor` on connect/disconnect (authenticated members)
- Public addresses only; no private keys / seed phrases
- Deduped shared webhook list (not one webhook per wallet)
- Active auto-register networks limited to ETH + BNB + Solana when IDs configured
- Solana persists even without Alchemy webhook ID (pending ID for realtime Alchemy sync)

## 4. API audit (live HTTP — no fabricated passes)
- Status counts: {'PASS': 11, 'QUOTA': 1, 'NOT_CONFIGURED': 3, 'SET': 1, 'KNOWLEDGE_ONLY': 1, 'PARTIAL': 3}
- `dexscreener`: **PASS** (2324ms) — HTTP 200
- `rugcheck`: **PASS** (2803ms) — HTTP 200 score=101
- `helius`: **PASS** (2004ms) — HTTP 200
- `alchemy_eth`: **PASS** (2863ms) — HTTP 200
- `alchemy_bnb`: **PASS** (2980ms) — HTTP 200
- `alchemy_solana`: **PASS** (2061ms) — HTTP 200
- `birdeye`: **QUOTA** (2523ms) — HTTP 400
- `nansen`: **NOT_CONFIGURED** (0ms) — no key
- `coingecko`: **PASS** (3415ms) — HTTP 200 key=no
- `jupiter`: **PASS** (2899ms) — quote endpoints HTTP 200 (lite + keyed)
- `goplus`: **PASS** (4883ms) — HTTP 200 (public; GOPLUS_APP_KEY missing)
- `gemini`: **NOT_CONFIGURED** (0ms) — no key
- `flux`: **NOT_CONFIGURED** (0ms) — no url
- `supabase`: **PASS** (3549ms) — HTTP 200
- `walletconnect`: **SET** (0ms) — len=32
- `gmgn`: **KNOWLEDGE_ONLY** (0ms) — no runtime API key in SyNexus app integrations
- `openai`: **PASS** (4062ms) — HTTP 200
- `webhook_eth`: **PARTIAL** (0ms) — id=N sign=Y auth=Y
- `webhook_bnb`: **PARTIAL** (0ms) — id=N sign=Y auth=Y
- `webhook_sol`: **PARTIAL** (0ms) — id=N sign=Y auth=Y

Notes:
- Birdeye: history smoke previously PASS; price endpoint currently QUOTA (CU)
- DexScreener: intermittent HTTP 429 under load; module path still LIVE when not throttled
- CoinGecko: public ping PASS without key; Pro key still empty
- GMGN: knowledge-only (no app runtime API)
- RugCheck: public PASS without key

## 5. Hera
- Cross-verify module: Dex LIVE, Helius LIVE, RugCheck LIVE, Birdeye QUOTA, Nansen/Flux NOT_CONFIGURED
- Unavailable providers reported as NOT_CONFIGURED / QUOTA — no fabricated intel
- SyNScan/SyncScan: RugCheck advisory + Alchemy metadata assist paths present

## 6. Alexis
- Lockdown tests: **10/10 PASS** — hardOff=true, mayExecute=false
- Paper/simulation only; live fills rejected even if env flags true
- Security veto rejects honeypot/scam/missing screens

## 7. Performance & security
- Webhook rate limit + body size guard + signature fail-closed
- Caching: existing Dex/Birdeye client caches retained
- **Security issue:** `VITE_BIRDEYE_API_KEY` still set — embeds in client bundle; clear after confirming server `BIRDEYE_API_KEY`
- `VITE_REVENUECAT_TEST_API_KEY` present (test) — confirm not production secret
- Alchemy/Helius/OpenAI keys not referenced as VITE_ secrets in client
- Git tracks only `.env.example` templates (no secret env files)

## 8. Build / typecheck
- `tsc -b`: **PASS** (exit 0)
- `npm run build`: **PASS** (`dist/` produced)
- Vite native config-extension warnings only (non-blocking)

## Remaining corrections (owner actions)
1. Paste Alchemy **webhook IDs** for ETH, BNB, and Solana into `.env.local` (and Vercel)
2. Optionally set `ALCHEMY_WEBHOOK_SIGNING_KEY_BNB_MAINNET` (or rely on shared key)
3. Paste Nansen / Flux / Gemini / CoinGecko Pro / Cron / VAPID / ElevenLabs if required
4. Clear `VITE_BIRDEYE_API_KEY` to keep Birdeye server-side only
5. Approve `vercel env add` / push of new local secrets when ready (not done here)

## Overall launch readiness
**NOT READY for webhook-dependent monitoring launch** until webhook IDs are configured.
**PARTIAL ready** for market intel / Hera advisory / Alexis paper: core Solana+EVM RPCs, Dex, RugCheck, Helius, OpenAI, Supabase, WalletConnect are live.

## Update — Alchemy webhook IDs provisioned

- Discovered existing Alchemy team webhooks: ETH (`SyNexus-Ethereum-Mainnet`), Solana (`SyNexus-SOL-Mainnet`)
- Created missing BNB webhook: `SyNexus-BNB-Mainnet` → `https://www.synexus.pro/api/alchemy/webhook`
- Wrote all three `ALCHEMY_ADDRESS_WEBHOOK_ID_*` + per-network signing keys into local `.env.local`
- Pushed 12 Alchemy webhook/auth/signing variables to Vercel (`production,preview,development`)
- Secrets not printed; no live trading; no code deploy (env-only). Redeploy production when you want runtime to pick up new env.
