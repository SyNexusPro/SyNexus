# SyNexus Phase 4 — Full API Integration and Intelligence Audit

**Captured:** 2026-12-09 (America/Chicago session)  
**Repo:** `/Users/chrisdebates/SyNexus`  
**Branch:** `feature/alexis-titan-myrmidon-integration`  
**Live trading:** OFF (`ALEXIS_LIVE_EXECUTION_HARD_OFF = true`)  
**Production deploy:** not performed  

## Hard limitation (tested, not assumed)

Vercel MCP `filter_project_envs` with `decrypt=false` returns **key names only**. Sensitive values are encrypted/empty in the API response (`decrypted=false`, `value_len=0` for most secrets).  

**Therefore:** production secret *contents* and production auth success were **not** verified by decrypting Vercel. Presence is **by variable name**. Live connectivity/auth tests used **local `.env.local`**.

---

## Executive verdict

| Area | Verdict | Evidence basis |
| --- | --- | --- |
| Core Solana intel (Helius + DexScreener + GoPlus + Hera failover) | **PASS (local)** | Live probes after IPv4-first DNS fix |
| Multichain Alchemy (local multi-net) | **PASS (local ETH)** | `eth_blockNumber` ~249ms |
| Alexis paper + lockdown | **PASS** | `simulationOnly=true`, `mayExecuteRealFills=false` |
| Build / TypeScript / Olympus phase4 regression | **PASS** | `tsc -b`, `vite build`, unit suites |
| Vercel-only keys without code wiring | **FAIL (configured, not integrated)** | Nansen, RugCheck, Flux, Gemini, orphan `sba_*`, typo `VITE_SOLONA_RPC_URL` |
| Birdeye (local) | **FAIL (quota)** | HTTP 400 `Compute units usage limit exceeded` |
| Lint script | **NOT CONFIGURED** | No `npm run lint` |
| Production webhook/Notify completeness | **PARTIAL / historically blocked** | Prior Alchemy readiness; not re-verified via decrypt |

---

## 1) API inventory

### Vercel production (names only — 61 env rows, `hiddenProductionEnvCount=0`)

Inventoried providers / infra keys include:

`ALCHEMY_API_KEY`, `ALCHEMY_SOLANA_RPC_URL`, `BIRDEYE_API_KEY`, `BIRDEYE_API_URL`, `COINGECKO_API_KEY`, `COINGECKO_API_URL`, `DEXSCREENER_API_URL`, `FLUX_*`, `Gemini_API_Key`, `HELIUS_API_KEY`, `HELIUS_RPC_URL`, `HERA_INGEST_TOKEN`, `JUPITER_API_KEY`, `LANGFUSE_*`, `NANSEN_API_KEY`, `NANSEN_API_URL`, `OPENAI_API_KEY`, `RAYDIUM_API_URL`, `RUGCHECK_API_KEY`, Supabase/Postgres set, Titan keys, `VITE_WALLETCONNECT_PROJECT_ID`, `VITE_SOLONA_RPC_URL` (**typo**), orphan `sba_63bcb7d7c2243184d3a6bd4c10a92b0ffad70622`.

**Missing from Vercel inventory (relative to local/code expectations):** most Alchemy per-chain RPC URLs, `ALCHEMY_NOTIFY_AUTH_TOKEN`, `ALCHEMY_ADDRESS_WEBHOOK_ID_*`, `ALCHEMY_WEBHOOK_SIGNING_KEY`, `CRON_SECRET`, `GOPLUS_APP_KEY`, `ELEVENLABS_API_KEY`, `VITE_BIRDEYE_API_KEY` (Vercel uses `BIRDEYE_API_KEY` instead).

### Local `.env.local` (presence/length only — **42** non-empty keys)

Present and used in probes: `HELIUS_API_KEY`, `ALCHEMY_API_KEY` + multi-net RPCs, `OPENAI_API_KEY`, `VITE_BIRDEYE_API_KEY`, `SYNEXUS_TITAN_API_KEY`, Langfuse, Supabase URL/anon.  

**Local gaps:** valid `SUPABASE_SERVICE_ROLE_KEY` quarantined (`SUPABASE_SERVICE_ROLE_KEY_INVALID_LOCAL`); no `JUPITER_API_KEY` locally (quote still worked via public Jupiter path); no `VITE_WALLETCONNECT_PROJECT_ID`; no `DEXSCREENER_API_URL` (default public base used).

### Duplicate / incorrect naming

| Issue | Status |
| --- | --- |
| `VITE_SOLONA_RPC_URL` vs code `VITE_SOLANA_RPC_URL` | **FAIL** — typo, unused |
| Orphan `sba_…` key | **FAIL** — unused |
| `HELIUS_RPC_URL` + `HELIUS_API_KEY` | **PARTIAL** — possible duplicate; code prefers key-built endpoint |
| `BIRDEYE_API_URL` / `COINGECKO_API_URL` | **FAIL (unused)** — hosts hardcoded in clients |
| `Gemini_API_Key` nonstandard casing | **FAIL (unused)** |

---

## 2) Provider matrix (tested where possible)

Legend: **PASS / PARTIAL / FAIL / NOT CONFIGURED / NOT TESTED**

| Provider | Vercel env name | Local env | Code integrated into services | Auth / connectivity (local test) | Notes |
| --- | --- | --- | --- | --- | --- |
| **Helius** | PASS | PASS | PASS (Solana primary, intel, discovery) | **PASS** `getHealth` 326ms | Primary Solana |
| **Alchemy** | PARTIAL (key + Solana URL only on Vercel) | PASS (multi-net local) | PASS (Token API, portfolio, watchlist routes) | **PASS** ETH `eth_blockNumber` ~249ms | Notify/webhook IDs still incomplete historically |
| **DexScreener** | PASS (`DEXSCREENER_API_URL`) | PASS (default URL) | PASS (Hera/Alexis/SyNScan/dashboard) | **PASS** after IPv4-first fix; intermittent timeouts without it | Public API |
| **Birdeye** | PASS (`BIRDEYE_API_KEY`) | PASS (`VITE_BIRDEYE_API_KEY`) | PARTIAL (movers + crossVerify) | **FAIL** CU limit exceeded | Key present; quota exhausted |
| **CoinGecko** | PASS | PARTIAL (no local pro key) | PASS (buyGate price + Pulse) | **PASS** public simple price ~254ms | `COINGECKO_API_URL` unused |
| **GoPlus** | NOT CONFIGURED | PARTIAL (optional key absent) | PASS (SyNScan / buyGate / EVM gate) | **PASS** public Solana security ~475ms | Works without `GOPLUS_APP_KEY` |
| **Jupiter** | PASS | NOT CONFIGURED | PASS (Trade quotes, routeCompare) | **PASS** quote ~322ms | No live Alexis execution |
| **OpenAI** | PASS | PASS | PASS (Hera/Alexis) | **PASS** `/v1/models` ~1137ms | |
| **Supabase** | PASS | PARTIAL | PASS | **PARTIAL** anon health OK; service role missing locally | |
| **WalletConnect** | PASS | NOT CONFIGURED | PASS (Reown/Trade UI) | **PARTIAL** — no browser wallet session tested | |
| **Langfuse** | PASS | PASS | PASS (Hera traces) | NOT TESTED (optional telemetry) | |
| **Nansen** | PASS | NOT CONFIGURED | **FAIL** | NOT TESTED | Env only |
| **RugCheck** | PASS | NOT CONFIGURED | **FAIL** | NOT TESTED | Env only |
| **Flux** | PASS | NOT CONFIGURED | **FAIL** | NOT TESTED | Env only |
| **Gemini** | PASS | NOT CONFIGURED | **FAIL** | NOT TESTED | Env only |
| **Raydium `RAYDIUM_API_URL`** | PASS | NOT CONFIGURED | **FAIL** (adapter exists; env unused) | NOT TESTED | Discovery via Dex labels |
| **GMGN** | NOT CONFIGURED | NOT CONFIGURED | PARTIAL (knowledge rule + fee schedule compare) | NOT TESTED | Knowledge-only; no API key; no live swap |
| **ElevenLabs** | NOT CONFIGURED | NOT CONFIGURED | PARTIAL (TTS routes exist) | NOT TESTED | |
| **Cron secret** | NOT in MCP list | NOT CONFIGURED | PASS (cron routes) | NOT TESTED | |

### Totals (provider-level)

- **Discovered / named APIs & infra keys:** ~35 provider-relevant Vercel names (+ Supabase/Postgres/Vercel platform)  
- **Successfully connected in local live tests:** Helius, Alchemy ETH, DexScreener, CoinGecko, GoPlus, Jupiter, OpenAI, Supabase anon  
- **Auth/quota failure:** Birdeye (CU exceeded)  
- **Configured on Vercel but not integrated in code:** Nansen, RugCheck, Flux, Gemini, `RAYDIUM_API_URL`, unused URL overrides, orphan `sba_*`  
- **Missing / mismatched configs:** `VITE_SOLONA` typo; local service role; Vercel Alchemy multi-net/Notify gaps; no GMGN key  

---

## 3) Hera intelligence (actually tested)

Probe mint: BONK `DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263`  
Runner: `scripts/phase4-probe-pieces.mjs` (after Dex IPv4-first client fix)

| Test | Status | Evidence |
| --- | --- | --- |
| `loadMarketReading` | **PASS** | `status=available`, `source=DexScreener`, price/liq/vol/mcap/buys/sells populated (~6.3s) |
| Failover behavior | **PASS** | Earlier run (Dex unavailable) returned **GeckoTerminal** without inventing prices |
| `buildDexMarketBrief` | **PASS** | `ok=true`, `freshness=LIVE`, price+liq present (~12s) |
| `coordinateResearchDetailed` | **PASS** | `marketFreshness=LIVE`, `securityFreshness=LIVE`, brief includes `[LIVE]` and still labels some UNAVAILABLE fields honestly; `cannot trade` present (~13s) |
| Fabrication check | **PASS** | When Dex was down, status/source reflected Gecko or UNAVAILABLE — no fake numbers invented |

Solana prioritized; multichain Alchemy/EVM paths remain in code (ETH probe PASS).

---

## 4) Alexis trading intelligence (paper only — tested)

| Test | Status | Evidence |
| --- | --- | --- |
| Live lockdown | **PASS** | `hardOff=true`, `mayExecuteRealFills=false`, `liveWorkersArmed=false` |
| `buildAlexisBriefing` | **PASS** | `simulationOnly=true`, market/security text populated, guidance includes “Live trading stays locked” |
| Cross-verify in briefing path | **PASS** | Dex LIVE + Helius LIVE; Birdeye UNAVAILABLE (quota); agreement `partial` |
| Live trade / swap / transfer | **PASS (blocked)** | Hard-off constant + briefing guidance; no execution attempted |

Historical/learned data stores were **not deleted**. Persistence suite covered under regression.

---

## 5) SyNScan / security / reliability

| Test | Status | Evidence |
| --- | --- | --- |
| GoPlus buyGate | **PASS** | `allowed=true`, `guarantee=false` for BONK |
| Gateway `screenGatewayMint` | **PASS** | `synScan=true`, Dex assist string present |
| Server-side secrets in frontend | **PASS** | Probe found no `import.meta`/`process.env` server secret wiring in `src/` |
| Caching / rate limit / failover | **PASS (code + observed)** | Dex client cache/rate-limit/failover; Hera market → Gecko fallback observed |
| Birdeye credit consumption | **FAIL** | Local key hit compute-unit limit — avoid further unnecessary Birdeye calls until quota resets |

Safe fix applied during audit: `dns.setDefaultResultOrder("ipv4first")` in `lib/server/market/dexscreener.ts` to stop Node undici hangs when IPv6 is preferred but unreachable. **No UI changes. No deploy. No feature removal.**

---

## 6) Build and regression (actually run)

| Suite | Status |
| --- | --- |
| `npm run test:dexscreener` | PASS |
| `npm run test:research-agents` | PASS |
| `npm run test:hera-upgrades` | PASS |
| `npm run test:alexis-lockdown` | PASS |
| `npm run test:alchemy` | PASS |
| `npm run test:olympus-phase4` | PASS |
| `tsc -b` | PASS |
| `vite build` | PASS |
| `npm run lint` | **NOT CONFIGURED** |

Artifacts: `docs/testing-reports/phase4-api-intelligence-audit/PHASE4-API-AUDIT.json` (initial harness), this report, probe JSON at runtime `/tmp/phase4-pieces.json` (session).

---

## 7) Rate limits / estimated consumption (observed)

| Provider | Observed | Estimate / note |
| --- | --- | --- |
| DexScreener | Soft client cap ~55/min; public docs ~60/min class | Cache TTL ~8s reduces duplicate dashboard/Hera hits |
| Birdeye | **CU limit exceeded** on local key | Stop nonessential Birdeye until plan/quota restored |
| Alchemy / Helius | Single health/block probes succeeded | Keep shared caching; avoid per-keystroke RPC |
| GoPlus / CoinGecko public | OK under light audit load | Watch CG public rate if Pulse polls aggressively |
| OpenAI | Models list OK | Hera/Alexis conversational cost dominates vs market APIs |

---

## 8) Security vulnerabilities / risks found

1. **Configured-but-unused third-party keys on Vercel** (Nansen/RugCheck/Flux/Gemini) — credential sprawl; rotate if unused.  
2. **Misnamed `VITE_SOLONA_RPC_URL`** — silent misconfiguration risk.  
3. **Orphan `sba_*` env var** — unexplained secret surface.  
4. **Local invalid Supabase service role quarantined** — server admin paths PARTIAL locally.  
5. **Birdeye quota exhaustion** — market overlays degrade (crossVerify marks UNAVAILABLE correctly).  
6. **Node IPv6 preference** caused Dex timeouts until IPv4-first fix (reliability, not key leak).  
7. **No evidence** of API keys printed in audit outputs or frontend secret env wiring in the probed paths.

---

## 9) Recommended corrections (safe; no deploy)

1. Rename Vercel `VITE_SOLONA_RPC_URL` → `VITE_SOLANA_RPC_URL` (or add correct name).  
2. Delete or document orphan `sba_*` key.  
3. Decide for each unused Vercel key: **integrate** or **remove** — Nansen, RugCheck, Flux, Gemini, `*_API_URL` overrides.  
4. Restore valid local Supabase service role from owner vault (do not commit).  
5. Sync Alchemy Notify signing + shared webhook IDs when Address Activity goes live.  
6. Restore Birdeye quota or temporarily prefer Dex/Helius-only overlays.  
7. Keep GMGN knowledge-only until an explicit read-only client decision.  
8. Add a `lint` script if you want CI lint gates (currently absent).

---

## 10) Additional APIs genuinely needed?

**Not yet.** Do not purchase new providers until Vercel’s unused Nansen/RugCheck/Flux/Gemini keys are either wired with real product value or removed.  

Current integrated stack (Helius + Alchemy + DexScreener + GoPlus + Jupiter + CoinGecko + optional Birdeye) is sufficient for Solana-primary Titan intel **if** keys stay healthy and DNS/failover remain in place.

---

## Artifact index

- This report: `docs/testing-reports/phase4-api-intelligence-audit/PHASE4-API-INTELLIGENCE-AUDIT.md`  
- Harness: `scripts/phase4-api-intelligence-audit.mjs`, `scripts/phase4-probe-pieces.mjs`  
- Prior related: `docs/testing-reports/dexscreener-integration/`, `docs/testing-reports/alchemy-prod-readiness/`  
