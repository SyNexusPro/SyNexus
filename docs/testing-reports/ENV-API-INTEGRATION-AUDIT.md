# SyNexus Environment Variable & API Integration Audit

**Scope:** Titan AI / Hera / Alexis / SyNScan / market providers  
**Repo:** `/Users/chrisdebates/SyNexus`  
**Source of truth for local keys:** `.env.local` (presence + length only — **no secret values**)  
**Captured:** 2026-12-09  
**Live trading:** OFF  
**Deletes / deploy / purchases:** none  

## Method

1. Inventory `.env.local` key names and lengths (never print values).  
2. Compare against code integrations under `lib/server/**`, `api/**`, `src/**`.  
3. Run **read-only** connectivity/auth probes.  
4. Confirm `.env*` is gitignored and not tracked (except `.env.example`).  
5. Confirm private server keys are not referenced via `import.meta.env` in `src/`.  

**Rule:** A key existing is not enough. Status below requires an actual successful (or clearly failing) request.

---

## Git / secret hygiene

| Check | Result |
| --- | --- |
| `.gitignore` covers `.env*` | **PASS** — `.env.local`, `.env.phase5.local`, `.env.vercel.pull` ignored |
| Tracked env secrets in git | **PASS** — only `.env.example` listed by `git ls-files` |
| Server secrets in frontend `import.meta.env` | **PASS** — no `HELIUS_API_KEY` / `ALCHEMY_API_KEY` / `OPENAI_API_KEY` / `NANSEN_*` / `SUPABASE_SERVICE_*` via Vite |
| Known public-client keys | `VITE_BIRDEYE_API_KEY`, `VITE_SUPABASE_ANON_KEY`, `VITE_WALLETCONNECT_PROJECT_ID` (when set) — intentional publishable surface |

---

## `.env.local` summary

- **45** keys total · **42** non-empty  
- Present & used in probes: Helius, Alchemy multi-net, OpenAI, Birdeye (`VITE_`), Supabase URL/anon, Titan partner key, Langfuse  
- Empty / absent locally for wired servers: Nansen, Flux, Gemini, RugCheck key (public OK), CoinGecko pro key, Jupiter key, WalletConnect, valid Supabase service role  
- Quarantine present: `SUPABASE_SERVICE_ROLE_KEY` empty; `SUPABASE_SERVICE_ROLE_KEY_INVALID_LOCAL` set (len=40)  
- Optimism URL empty (correct — Optimism excluded)  
- BCH RPC empty + `ALCHEMY_BITCOIN_CASH_DISABLED=true`  

---

## Provider scoreboard (verified)

| Provider | Local env | Code integrated | Connectivity / auth (this audit) | Status |
| --- | --- | --- | --- | --- |
| **Helius** | `HELIUS_API_KEY` SET | PASS (Solana primary) | REAL PASS `getHealth` ~308ms | **OPERATIONAL** |
| **Alchemy** | API key + multi-net RPCs SET; Notify/signing EMPTY | PASS | REAL PASS 10/11 nets; BCH FAIL (disabled/misconfigured path) | **OPERATIONAL** (BCH excluded/failed) |
| **DexScreener** | `DEXSCREENER_API_URL` unset (default public base) | PASS | REAL PASS 11/11 smoke; Hera market LIVE | **OPERATIONAL** |
| **RugCheck** | Key unset (public OK) | PASS | REAL PASS summary ~score 101 | **OPERATIONAL** |
| **Birdeye** | `VITE_BIRDEYE_API_KEY` SET; `BIRDEYE_API_KEY` unset | PASS (server+client) | History REAL PASS; `/defi/price` **QUOTA** | **PARTIAL** |
| **CoinGecko** | Pro key unset | PASS (public) | REAL PASS WSOL usd price | **OPERATIONAL** (public) |
| **GoPlus** | `GOPLUS_APP_KEY` unset | PASS (SyNScan) | REAL PASS token_security | **OPERATIONAL** (public) |
| **Jupiter** | Key unset | PASS (quotes) | REAL PASS quote HTTP 200 | **OPERATIONAL** (public quote) |
| **OpenAI** | SET | PASS (Hera/Alexis) | REAL PASS `/v1/models` | **OPERATIONAL** |
| **Supabase** | URL/anon SET; service role EMPTY/quarantined | PASS | Anon health REAL PASS; admin paths limited | **PARTIAL** |
| **Nansen** | MISSING locally (on Vercel by name) | PASS (client wired) | NOT_CONFIGURED — no real local key | **REQUIRES CONFIG** |
| **FluxRPC** | MISSING locally | PASS (client wired) | NOT_CONFIGURED | **REQUIRES CONFIG** |
| **Gemini** | MISSING locally (`Gemini_API_Key` on Vercel) | PASS (client wired) | NOT_CONFIGURED | **REQUIRES CONFIG** |
| **GMGN** | No API key / knowledge rule only | PARTIAL (knowledge + fee schedule) | No GMGN API connectivity test (by design) | **KNOWLEDGE ONLY** |
| **WalletConnect** | `VITE_WALLETCONNECT_PROJECT_ID` MISSING | PASS (Reown UI) | Not exerciseable without project id / browser | **REQUIRES CONFIG** |
| **Langfuse** | SET | PASS (optional traces) | Not re-probed this pass | **CONFIGURED (untested live)** |
| **Alchemy Notify / webhooks** | Signing + Notify + webhook IDs MISSING | PASS (code present) | Cannot sync watchlists without tokens | **REQUIRES CONFIG** |

---

## Hera & Alexis access (REAL probes)

Mint under test: BONK (read-only).

| Check | Result |
| --- | --- |
| Hera `loadMarketReading` | **PASS** — DexScreener LIVE (price/liq/vol/mcap/buys/sells) |
| Hera Dex market brief | **PASS** — LIVE |
| Hera research agents | **PASS** — market LIVE + security LIVE; still labels UNAVAILABLE honestly; cannot trade |
| SyNScan gate | **PASS** — GoPlus + Dex/Rug assist; `guarantee=false` |
| Cross-verify | **PASS** — Dex LIVE, Helius LIVE, RugCheck LIVE, Birdeye QUOTA, Nansen/Flux NOT_CONFIGURED; agreement=partial |
| Alexis briefing path | **PASS** — `simulationOnly=true`, hardOff, no fills |

Authorized providers Hera/Alexis can reach **now** with local env: DexScreener, Helius, GoPlus, RugCheck (public), Alchemy (EVM), OpenAI, CoinGecko public, Jupiter quotes, Birdeye history (when CU allows).  
**Not reachable locally until keys synced:** Nansen, Flux, Gemini.

---

## Issues found (no deletions performed)

| Issue | Severity | Notes |
| --- | --- | --- |
| Nansen / Flux / Gemini on Vercel but missing in `.env.local` | High for those features | Clients ready; live auth unverified locally |
| Birdeye `/defi/price` CU quota | Medium | History still works; server cools down on quota |
| `SUPABASE_SERVICE_ROLE_KEY` empty + invalid quarantine key | Medium | Server admin/webhook persistence limited locally |
| Alchemy Notify / webhook signing / IDs missing | Medium | Address Activity auto-watchlist blocked |
| `VITE_WALLETCONNECT_PROJECT_ID` missing locally | Medium | Wallet connect UI cannot complete |
| `BIRDEYE_API_KEY` vs `VITE_BIRDEYE_API_KEY` | Low | Server accepts either; only Vite key set locally |
| `DEXSCREENER_API_URL` unset | Low | Defaults to official HTTPS base (OK) |
| `HELIUS_RPC_URL` unset | Low | Code builds endpoint from `HELIUS_API_KEY` |
| BCH Alchemy probe FAIL / disabled | Low | Intentionally disabled until verified endpoint |
| Empty `ALCHEMY_OPTIMISM_RPC_URL` | OK | Optimism excluded by policy |
| GMGN | Info | Knowledge-only; no live GMGN API key integration |

---

## Duplicate / naming notes

- Prefer **one** Birdeye secret: set server `BIRDEYE_API_KEY` for Titan server paths; keep `VITE_BIRDEYE_API_KEY` only if client movers must stay direct-to-Birdeye.  
- Vercel historically had typo `VITE_SOLONA_RPC_URL` — **not** present in current `.env.local`.  
- Do not treat Vercel `[SENSITIVE]` pull placeholders as real keys.

---

## Connectivity evidence (this run)

| Probe | Result | Latency (approx) |
| --- | --- | --- |
| DexScreener token + full smoke | PASS 11/11 | ~0.3–0.6s class |
| Helius health | PASS | ~308ms |
| Alchemy multi-net | PASS 10 · FAIL 1 (BCH) | — |
| RugCheck summary | PASS | ~0.6–14s (variable) |
| Birdeye history | PASS | — |
| Birdeye price | QUOTA | ~0.6s |
| CoinGecko simple price | PASS | ~525ms |
| GoPlus Solana security | PASS | ~646ms |
| Jupiter quote | PASS | ~498ms |
| OpenAI models | PASS | ~1132ms |
| Supabase anon health | PASS | ~674ms |

---

## Recommended owner actions (no auto-changes to secrets)

1. Paste real local (gitignored) values for `NANSEN_API_KEY`, `FLUX_RPC_URL`, `Gemini_API_Key`/`GEMINI_API_KEY` if those features should go OPERATIONAL.  
2. Restore a valid `SUPABASE_SERVICE_ROLE_KEY` / `SUPABASE_SECRET_KEY` locally (keep invalid quarantine as-is).  
3. Add `VITE_WALLETCONNECT_PROJECT_ID` for wallet UX.  
4. Fill Alchemy Notify + webhook IDs when Address Activity is ready.  
5. Re-run `npm run phase5:verify` after syncing keys.  

Do **not** mark Nansen/Flux/Gemini operational until those REAL probes pass.

---

## Bottom line

**Operational now (local, verified):** Helius, Alchemy (excl. BCH), DexScreener, RugCheck, CoinGecko public, GoPlus, Jupiter quotes, OpenAI, Hera/Alexis paper intel path.  

**Partial:** Birdeye (history OK, price CU), Supabase (anon OK, service role missing).  

**Requires configuration:** Nansen, Flux, Gemini, WalletConnect, Alchemy Notify/webhooks.  

**Knowledge only:** GMGN.  

Full related artifacts: `docs/testing-reports/titan-olympus-phase5/`, `docs/testing-reports/dexscreener-integration/`.
