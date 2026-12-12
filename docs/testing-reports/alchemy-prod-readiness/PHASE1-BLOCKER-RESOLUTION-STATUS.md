# Phase 1 final blocker resolution — status board

**Date:** 2026-12-08  
**Deploy:** not performed  
**Phase 1 complete?** **NO** — production blockers remain  

Manual Alchemy steps: `ALCHEMY-DASHBOARD-WEBHOOK-SETUP.md`

---

## Item status

| # | Item | Status | Evidence / notes |
| --- | --- | --- | --- |
| 1 | Shared Address Activity webhooks for all production EVM nets | **BLOCKED** | Code + env names ready (shared watchlists, per-network signing keys). Owner must create webhooks in Alchemy and fill IDs/tokens. |
| 2 | Webhook endpoint `https://www.synexus.pro/api/alchemy/webhook` | **BLOCKED** | Code path + gateway rewrite correct; **production HTTP 404** (routes not deployed). Local URL helper returns exact URL. |
| 3 | Exact secrets to obtain + dashboard steps | **PASS** | Documented in `ALCHEMY-DASHBOARD-WEBHOOK-SETUP.md` (Notify token, webhook IDs, shared + per-network signing keys). |
| 4 | Invalid local `SUPABASE_SERVICE_ROLE_KEY` | **PASS** (local quarantine) / **BLOCKED** (full REST restore) | Invalid 40-char local value quarantined to `SUPABASE_SERVICE_ROLE_KEY_INVALID_LOCAL` and cleared. Production Vercel secrets **cannot be decrypted** via CLI/MCP (`[SENSITIVE]`). Owner must paste service/secret key from Supabase or Vercel UI into local only — **do not rotate prod**. SQL migration path still works via `SUPABASE_DB_URL`. |
| 5 | Restore Helius + Titan env from authorized config | **PARTIAL** | `SYNEXUS_TITAN_API_KEY` **restored** from authorized Alexus snapshot (len=63). `HELIUS_API_KEY` **BLOCKED** — present on Vercel but secret pull denied; not found in accessible authorized backups. No secrets printed. |
| 6 | Bitcoin Cash RPC misconfig | **PASS** | Cleared mis-pointed URL; `ALCHEMY_BITCOIN_CASH_DISABLED=true`; client refuses bitcoin-mainnet masquerading as BCH; graceful disable until verified BCH URL. |
| 7 | Local / Vercel / Supabase sync | **BLOCKED** | Vercel has Alchemy API key, Solana RPC, Helius, Titan, Supabase secrets. Local missing Notify/signing/webhook IDs + Helius + valid Supabase service/secret. Cannot auto-sync secret values from Vercel. |
| 8 | E2E monitor / webhook auth / isolation / build | **PASS** (code-level) / **BLOCKED** (live webhook) | Tests **29/29** alchemy suite incl. isolation; lockdown **4/4**; `npm run build` **EXIT 0**. Live production webhook delivery **not** testable (404 + missing signing keys). |
| 9 | Preserve Hera/Alexis/memory/docs/integrations | **PASS** | No deletions; additive only. |
| 10 | Live trading disabled | **PASS** | Hard-off tests pass; `mayExecuteRealFills=false`. |

---

## Tests run (this session)

- `npm run test:alchemy` → **29 pass / 0 fail**
- Lockdown bypass → **4 pass**
- `npm run build` → **EXIT 0**
- Production webhook probe → **HTTP 404**

---

## Owner actions required before Phase 1 can be declared complete

1. Alchemy dashboard: create **6 shared** Address Activity webhooks (ETH/Base/Polygon/Arbitrum/Avalanche/BNB) → URL above → copy IDs + signing keys + Notify token into local **and** Vercel.  
2. Authorize **deploy** so `/api/alchemy/webhook` is live (today 404).  
3. Paste valid `SUPABASE_SECRET_KEY` / `SUPABASE_SERVICE_ROLE_KEY` into local `.env.local` from Supabase project `zyroyqcyjmcgdcywnjxn` (or Vercel UI) — do not rotate production.  
4. Paste `HELIUS_API_KEY` from Vercel Production UI into local `.env.local`.  
5. Re-run live webhook signature test after deploy + keys.

---

## Verdict

**Phase 1 is not complete.**  
Unresolved production blockers: Alchemy webhook credentials, production deploy of webhook route, Helius local restore, Supabase service/secret local REST restore.
