# Final Alchemy integration completion & production-readiness report

**Date:** 2026-12-08  
**Repo:** `/Users/chrisdebates/SyNexus`  
**Deploy:** **not performed** (awaiting owner approval)  
**Live trading:** hard-off (`ALEXIS_LIVE_EXECUTION_HARD_OFF = true`)

---

## 1. Pending change audit

| Metric | Result |
| --- | --- |
| `git status --short` lines | **46** (not 129; exam/report trees inflate recursive file counts) |
| Tracked deletions | **0** |
| Diff shape | **+additive** Alchemy/Hera/Alexis/SyNScan paths; Olympus pricing/copy edits remain additive |
| Removed Hera/Alexis/Helius/Birdeye/social/Crypto Academy | **No** — no feature modules deleted |
| Visual design changes | **None intentional** (wallet panel uses existing `syn-wallet__*` classes) |

Untracked Alchemy deliverables live under `lib/server/alchemy/`, `api/_routes/alchemy/`, `src/lib/alchemyWalletClient.ts`, `src/components/MultiChainAlchemyPanel.tsx`, migrations, and this report folder.

---

## 2. Environment variables (local vs Vercel)

### Classification

| Variable | Class | Local | Vercel production |
| --- | --- | --- | --- |
| `ALCHEMY_API_KEY` | **Required** (Token API) | SET | SET |
| `ALCHEMY_ETH_RPC_URL` | Required-or-derived | SET | missing (derived from API key OK) |
| `ALCHEMY_BASE_RPC_URL` | Required-or-derived | SET | missing |
| `ALCHEMY_POLYGON_RPC_URL` | Required-or-derived | SET | missing |
| `ALCHEMY_BNB_RPC_URL` | Required-or-derived | SET | missing |
| `ALCHEMY_AVALANCHE_RPC_URL` | Required-or-derived | SET | missing |
| `ALCHEMY_ARBITRUM_RPC_URL` | Required-or-derived | SET | missing |
| `ALCHEMY_BITCOIN_RPC_URL` | Optional (UTXO probe) | SET | missing |
| `ALCHEMY_BITCOIN_CASH_RPC_URL` | Optional (UTXO probe) | SET but **mis-pointed at bitcoin-mainnet host** | missing |
| `ALCHEMY_SOLANA_RPC_URL` | Optional secondary | SET | SET |
| `ALCHEMY_ETH_SEPOLIA_RPC_URL` | Testnet-only | EMPTY | missing |
| `ALCHEMY_BASE_SEPOLIA_RPC_URL` | Testnet-only | EMPTY | missing |
| `ALCHEMY_WEBHOOK_SIGNING_KEY` | **Required for realtime receive** | EMPTY | missing |
| `ALCHEMY_NOTIFY_AUTH_TOKEN` | **Required for scalable watchlist sync** | EMPTY | missing |
| `ALCHEMY_ADDRESS_WEBHOOK_ID_*` (per EVM net) | **Required for scalable monitoring** | EMPTY | missing |
| `HELIUS_API_KEY` | **Required for Solana primary** | EMPTY locally | SET on Vercel |
| `SYNEXUS_TITAN_API_KEY` | Required for Hera partner/watchlist API | EMPTY locally | SET on Vercel |
| `VITE_BIRDEYE_API_KEY` | Optional market overlays | SET | (not listed in Alchemy filter; may exist under other naming) |
| `GOPLUS_APP_KEY` | Optional (GoPlus works unauthenticated) | unset | unset |
| `SUPABASE_SERVICE_ROLE_KEY` | Required for REST storage path | **present but length 40 — REST rejects as Invalid API key** | SET (separate secret) |

**No keys were generated or overwritten** in Vercel or local working credentials.

---

## 3. Supabase Address Activity migration

| Step | Result |
| --- | --- |
| Migration file | `supabase/migrations/20261208_alchemy_address_activity.sql` |
| Rollback file | `supabase/migrations/20261208_alchemy_address_activity_rollback.sql` |
| Apply method | `postgres.js` against `SUPABASE_DB_URL` (`IF NOT EXISTS`) |
| Tables | `alchemy_webhook_events`, `alchemy_watchlist_addresses` **exist** |
| RLS | **enabled** on both; **no anon policies** (fail closed) |
| Indexes | PK + received_at/network/watched_address + customer_key |
| Dedup proof | insert same `event_id` twice → count remains **1** |
| pg_dump backup | skipped (`pg_dump` not installed); rollback SQL provided instead |
| REST via local service role | **blocked** (invalid/short key) — SQL path verified |

---

## 4. Scalable member wallet monitoring

Design: **one shared Alchemy Address Activity webhook per network**; members’ public addresses are added/removed via Notify `update-webhook-addresses` (≤500/batch). **No per-wallet webhook creation.**

| Piece | Status |
| --- | --- |
| `memberMonitor.ts` | connect/disconnect fan-out to all configured webhook IDs |
| `POST /api/alchemy/member-monitor` | Supabase-authenticated members |
| Wallet dashboard | auto connect/disconnect sync for Solana address + EVM lookup sync |
| Solana | recorded only; **Helius remains realtime primary** |
| Blocker until owner fills | `ALCHEMY_NOTIFY_AUTH_TOKEN` + `ALCHEMY_ADDRESS_WEBHOOK_ID_*` |

---

## 5. SyNScan EVM security (GoPlus)

| Rule | Status |
| --- | --- |
| GoPlus `token_security/{chainId}` | implemented (`lib/server/market/evmBuyGate.ts`) |
| Alchemy metadata never clears | enforced (`alchemyMetadataNeverClears`, `classifiedSafe: false`) |
| Gateway + SyNScan UI | wired (`synScanGate`, `/api/alchemy/wallet?view=synscan`, ShouldIBuyPanel) |
| Live GoPlus ETH probe | **ok** |
| Optimism | excluded |

---

## 6. Live API compatibility (verified this session)

Source: `docs/testing-reports/alchemy-prod-readiness/live-api-compat.json`

| Network | Probe | Token balances | Transfers |
| --- | --- | --- | --- |
| Ethereum | OK | OK | OK |
| Base | OK | OK | OK |
| Polygon | OK | OK | OK |
| BNB | OK | OK | OK |
| Avalanche | OK | OK | OK |
| Arbitrum | OK | OK | OK |
| Bitcoin | OK (`getblockcount`) | **not claimed** | **not claimed** |
| Bitcoin Cash | probe returns height but URL host equals **bitcoin-mainnet** → **treat BCH as misconfigured** | **not claimed** | **not claimed** |
| Solana (Alchemy) | OK slot | **not claimed** (Helius primary) | **not claimed** |
| Optimism | excluded | — | — |

---

## 7. Hera / Alexis intelligence smoke

`npx tsx scripts/smoke-alchemy-intel.mjs`

| Check | Result |
| --- | --- |
| Alchemy ETH wallet brief | `ok=true`, `LIVE`, **936 ms** |
| Secret leakage in summary | **false** |
| Provider failure (empty env) | `unavailableWithoutKey=true` (fail closed) |
| Alexis briefing | `simulationOnly=true`, **214 ms** |
| `mayExecuteRealFills` | **false** |
| GoPlus `guarantee` | **false** |
| Local Solana router primary | `alchemy` fallback because **local `HELIUS_API_KEY` missing** (Vercel has Helius) |

---

## 8. Test results (actual)

| Suite | Result |
| --- | --- |
| `npm run test:alchemy` | **25/25 pass** (client, router, webhooks, member monitor, GoPlus EVM) |
| Phase 3 lockdown + Myrmidon + paper + buyGate + Hera upgrades | **30/30 pass** |
| Production `npm run build` | **EXIT 0** (`dist/index.html` produced; existing Vite extension warnings only) |

Security/regression highlights: signature reject, event dedupe, env cannot arm live fills, honeypot veto, MCP refuses swap.

---

## 9. Remaining blockers (honest)

1. **Owner must create shared Alchemy Address Activity webhooks** (one per EVM network) pointing at `https://www.synexus.pro/api/alchemy/webhook`, then set signing key, Notify token, and webhook IDs — **without** creating a webhook per wallet.  
2. **Sync those env vars to Vercel production** (currently only `ALCHEMY_API_KEY` + `ALCHEMY_SOLANA_RPC_URL` present for Alchemy).  
3. **Local `HELIUS_API_KEY` / `SYNEXUS_TITAN_API_KEY` empty** — Solana primary + partner watchlist APIs degraded locally (Vercel has both).  
4. **Local `SUPABASE_SERVICE_ROLE_KEY` invalid for REST** (40-char) — SQL migration works; app REST storage may fall back to memory until key fixed (**do not auto-overwrite**).  
5. **`ALCHEMY_BITCOIN_CASH_RPC_URL` points at bitcoin-mainnet host** — BCH capability not verified; left unchanged.  
6. **Testnets** optional/empty.  
7. **No production deploy / TestFlight upload** this session.

---

## 10. TestFlight readiness

| Gate | Status |
| --- | --- |
| Production web build | **Ready to package** (build exit 0) |
| Live trading disabled FE+BE | **Yes** |
| Alchemy Token API multi-EVM | **Verified live** |
| Scalable monitoring | **Code ready**; blocked on owner webhook IDs + Notify token |
| Solana primary on device builds | Depends on shipping **Helius** env into the mobile/API host (present on Vercel) |
| Owner approval to deploy | **Required — not done** |

---

## 11. Preserve checklist

Hera, Alexis, Titan, Helius path, Birdeye overlays, social/community, Crypto Academy, paper trading, Olympus lockdown, and existing wallet Solana UX preserved. Optimism remains excluded.
