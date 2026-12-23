# API provider matrix — Hera / Alexis / SynScan

**ProbedAt:** 2026-12-16T11:31:14Z (matrix) + 11:34Z (Helius/Pyth recheck)  
**Secrets:** never printed — status codes and verdicts only.  
**Source:** `PROVIDER_MATRIX.json`

## Integration map

| Provider | Hera | Alexis (paper) | SynScan | Verdict |
| --- | --- | --- | --- | --- |
| DexScreener | research / venue | Spotter/Researcher prices | pairs / liquidity | **WORKING** (200) |
| GeckoTerminal | markets | tape assist | pools | **WORKING** (200) |
| CoinGecko | majors / FX | marks | reference | **WORKING** (200) |
| Birdeye | token intel | research | enrich | **WORKING** (200) |
| GoPlus | security notes | Challenger | security | **WORKING** (200) |
| RugCheck | rug signals | Challenger | rug | **WORKING** (200) |
| Jupiter (lite + keyed) | quotes | Risk/Operator sim | sell route | **WORKING** (200) |
| Raydium | venue | research | pools | **WORKING** (200) |
| Alchemy Solana RPC | wallet/read | backup RPC | reads | **WORKING** (200) |
| Arkham | intel | optional | — | **WORKING** (200) |
| **Pyth DouroLabs Bearer** | `pyth_price` / majors | oracle majors | — | **WORKING** (200) — prior “401” was wrong Hermes public probe |
| Turnstile (prod) | auth | — | — | **WORKING** (empty token → 403 fail-closed) |
| OpenAI | Realtime / exam | — | — | **CONFIGURED** (key present; billable) |
| Supabase | auth/RLS | journals | — | **CONFIGURED** |
| **Helius RPC** | primary Solana | paper marks / chain | SynScan RPC | **FAILED** (429 max usage) — **DEGRADED** product path via Alchemy fallback where wired |
| **Nansen** | smart-money intel | Recon optional | — | **FAILED** (403 credits/auth) |
| **Santiment** | sentiment | optional | — | **FAILED** (429) |

## Pyth 401 resolution

| Item | Finding |
| --- | --- |
| Wrong probe | Public Hermes-style URL without DouroLabs Bearer → **401** |
| Correct endpoint | `PYTH_API_URL` default `https://pyth.dourolabs.app` + path `/v1/fixed_rate@1000ms/history` |
| Auth | `Authorization: Bearer ${PYTH_API_KEY\|\|PYTH_BEARER_TOKEN}` (server-only) |
| Code | `lib/server/market/pyth.ts` — no Hermes public fallback inventing prices |
| Local + intended Vercel | Key name present; live Bearer probe **200** with `s:ok` bars |
| Hera wiring | `intelligenceRouter` / `venueDesk` / approved `pyth_price` tool |

**Status: PASS** (authorization method + endpoint verified).

## Product impact of degraded/failed

| Verdict | Impact |
| --- | --- |
| Helius 429 | SynScan/Hera Solana primary RPC throttled; Alchemy working as alternate where used |
| Nansen 403 | Smart-money dossier depth unavailable — Hera must say UNAVAILABLE, not invent |
| Santiment 429 | Sentiment enrich unavailable |

Owner actions: rotate/upgrade Helius; restore Nansen credits; optional Santiment plan — see `CREDENTIAL_ROTATION.md`. Do not interrupt paper run for key surgery unless using a separate key.
