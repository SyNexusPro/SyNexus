# Cryptocurrency API inventory — Alexis / SyNexus / backup vault

**Scope:** Original Alexis (`/Users/chrisdebates/Alexus` + `Alexus-credentials`), authoritative SyNexus (`/Users/chrisdebates/SyNexus`), protected vault (`Documents/SyNexus-Complete-Backup`).  
**Rule:** No API key or secret values are shown. Credentials were not deleted, regenerated, or overwritten.

---

## Birdeye (priority)

| Location | Variable | Present | Operational note |
|---|---|---|---|
| SyNexus `.env.local` | `VITE_BIRDEYE_API_KEY` | **SET** | Same fingerprint as backup `.env.local` |
| Backup vault Synexus snapshots | `VITE_BIRDEYE_API_KEY` | **SET** | Matches live SyNexus local |
| Alexus `.env` | `BIRDEYE_API_KEY` | **ABSENT** | Code provider exists (`src/intel/providers/birdeye.ts`) but never keyed |
| Vercel project `synexus` | *(none)* | **MISSING** | Birdeye is **not** in Vercel env list |
| SyNexus server modules | — | No server Birdeye client | Client-only via `marketDataService.ts` |

**Live probe (no key printed):**
- `history_price` → **HTTP 200** with candle series (key accepted).
- `token_overview` → **HTTP 400** `Compute units usage limit exceeded`.
- Rapid retry → **HTTP 429** rate limit.
- Verdict: **credential works; plan is quota-constrained / partially degraded.**
- `npm run birdeye:check` falsely reports missing key because it reads `.env` only, not `.env.local`.

**Security issue:** `VITE_` prefix embeds the Birdeye key in the browser bundle. Alexis expects server-only `BIRDEYE_API_KEY`.

---

## Presence matrix (local trees)

| API / secret | Alexus | Alexus-credentials | SyNexus `.env.local` | Backup Synexus `.env.local` |
|---|---|---|---|---|
| Birdeye | absent (`BIRDEYE_API_KEY`) | — | **SET** (`VITE_…`) | **SET** |
| Helius | EMPTY | — | ABSENT | ABSENT |
| Jupiter API | **SET** | — | ABSENT | ABSENT |
| GMGN API | ABSENT in project `.env` | **SET** | ABSENT | ABSENT |
| GMGN private / signing key | — | **SET** | ABSENT (by design) | ABSENT |
| PumpPortal | enabled, key EMPTY | — | ABSENT | ABSENT |
| Solana RPC (Alexus) | EMPTY | — | — | — |
| `VITE_SOLANA_RPC_URL` | — | — | ABSENT | ABSENT |
| CoinGecko key | ABSENT | — | ABSENT | ABSENT |
| GoPlus key | ABSENT | — | ABSENT | ABSENT |
| OpenAI | **SET** | — | **SET** | **SET** |
| Anthropic | **SET** | — | ABSENT | ABSENT |
| `SYNEXUS_TITAN_API_KEY` / `HERA_INGEST_TOKEN` | **SET** | — | ABSENT locally | ABSENT |
| Supabase URL / service role | ABSENT | — | **SET** | **SET** |

Vault also stores Alexus owner snapshots and GMGN CLI env under `backups/pre-titan-trading-gateway-*/_owner_snapshots/` — **not modified**.

---

## Vercel (`synexus`) — configured names only

**Present (production unless noted):**  
`HELIUS_API_KEY`, `JUPITER_API_KEY`, `OPENAI_API_KEY`, `HERA_INGEST_TOKEN`, `SYNEXUS_TITAN_API_KEY`, Supabase URL/anon/service/JWT/secret keys, Titan model/base keys, WalletConnect project id, VAPID keys, Langfuse, Gemini (preview+production), owner auth vars.

**Notable gaps / issues:**
- **No `VITE_BIRDEYE_API_KEY` / `BIRDEYE_API_KEY`** on Vercel → production Titan movers will not use Birdeye unless keyed elsewhere.
- **No `GOPLUS_*`, `COINGECKO_*`, `GMGN_*`, `PUMPPORTAL_*`.**
- Typo env: `VITE_SOLONA_RPC_URL` (missing “A”) while code reads `VITE_SOLANA_RPC_URL` → RPC override likely **not applied** in production builds.

**Supabase secrets CLI:** not authenticated in this environment (`AccessTokenRequiredError`). App DB secrets appear to live primarily as **Vercel → Supabase** project env vars above, not as separately enumerable Edge Function secrets here.

---

## Alexis vs SyNexus — integrations not fully carried over

| Alexis capability | Alexis status | In SyNexus backend today | Gap |
|---|---|---|---|
| **Birdeye provider** (`BIRDEYE_API_KEY`) | Code yes, key never set | Client `VITE_BIRDEYE_API_KEY` only; **no server provider** | Key naming + server wiring; Vercel missing |
| **GMGN market/CLI** | Enabled; API+signing in credentials vault | Fee-schedule compare + docs only; **no `GMGN_API_KEY` in SyNexus** | Read-only GMGN not wired; **keep signing key out of web app** |
| **Jupiter keyed quotes** | Local key SET | Code supports `JUPITER_API_KEY`; **Vercel has it**; local SyNexus missing | Local/dev gap only if not pulled from Vercel |
| **Helius RPC / whale** | Env slot EMPTY locally | Server client + owner status; **Vercel has key**; local missing | Local/dev gap; prod likely OK if Vercel key valid |
| **PumpPortal** | Flag on, key empty | Launch-watch mentions only | Unused both sides |
| **CoinGecko keyed / Pro** | Optional provider | Public API + optional `COINGECKO_API_KEY` / plan | Keys never set either side |
| **GoPlus** | Keyless in `solanaGuard` | Keyless in `buyGate` (SyNScan) | Carried as public API |
| **RugCheck** | Keyless | Not a first-class SyNexus server module | Alexis-only path |
| **Anthropic** | SET | Not in SyNexus local/Vercel list | Not carried |
| **DexScreener / GeckoTerminal** | Keyless intel | Keyless Hera intel + client scanners | Carried |

---

## Who can use what

| Consumer | Operational feeds today | Blocked / weak |
|---|---|---|
| **Hera** | DexScreener + GeckoTerminal market intel; Helius mint/security when `HELIUS_API_KEY` present (Vercel prod); Jupiter quote compare when Jupiter key present; OpenAI | **No server Birdeye**; local Helius/Jupiter often unset; GMGN API not connected |
| **Alexis (SyNexus paper/Myrmidon)** | SyNScan/`buyGate` (GoPlus public + CoinGecko public price); Jupiter quote paths; lockdown hard-off | Live GMGN/execution keys intentionally not armed; no Birdeye in Alexis server path |
| **SyNScan** | GoPlus Solana token security (no app key); CoinGecko price overlay | Degrades if GoPlus/CoinGecko rate-limit; optional GoPlus app key unused |
| **Titan UI movers / charts** | Birdeye from **browser** when Vite key built in; DexScreener/Gecko fallbacks | Production build may lack Birdeye (not on Vercel); CU/429 limits; key exposed client-side |

---

## Secure consolidation plan (no duplicate subscriptions)

1. **One Birdeye subscription → server-only `BIRDEYE_API_KEY`**  
   - Reuse the existing SyNexus Birdeye credential (do not buy a second plan).  
   - Add Vercel **server** env `BIRDEYE_API_KEY` (and optionally local `.env.local` server name).  
   - Stop shipping it as `VITE_BIRDEYE_API_KEY` once a thin `/api/...` proxy serves movers/history.  
   - Point Alexis `intel/providers/birdeye.ts` at the same server env name when Alexis runs against Titan.

2. **Helius + Jupiter — already on Vercel**  
   - Treat Vercel as source of truth.  
   - For local Titan: `vercel env pull` into a gitignored file (or map names only) — do not create second Helius/Jupiter accounts.  
   - Fix `VITE_SOLONA_RPC_URL` → `VITE_SOLANA_RPC_URL` (or set correct name) so RPC override works without a new provider.

3. **GMGN**  
   - Keep `GMGN_PRIVATE_KEY` / keypair **only** in `Alexus-credentials` vault (never web/Vercel).  
   - If read-only GMGN intel is needed for Hera/Alexis: inject **`GMGN_API_KEY` alone** into Titan server secrets after owner approval.  
   - SyNexus docs already forbid swap skills / private key in-app.

4. **SyNScan**  
   - Keep GoPlus public path; optionally add `GOPLUS_APP_KEY` later for higher limits — same single key for Hera veto + Alexis `buyGate`.  
   - Optional CoinGecko demo/pro key once, shared by pulse board + SyNScan price overlay.

5. **Central module**  
   - Extend `integrationStatus.ts` / trading-gateway credential presence to include Birdeye + GMGN-read + GoPlus/CoinGecko.  
   - Single rate-limit gateway (like Alexis `Gateway`) shared by Hera intel, Alexis paper, and SyNScan so CU/429 storms are coordinated.

6. **Do not** regenerate or rotate keys in this pass; **do not** copy GMGN signing material into SyNexus; **do not** enable live trading.

---

## Hygiene finding (no credential changes made)

`docs/testing-reports/titan-ai-exam-20261208/ENV_LOCAL_BACKUP_KEYS_REDACTED.txt` is **misnamed** — it still contains plaintext key material for several env vars. Owner should replace contents with redacted placeholders in a controlled edit; this inventory did **not** overwrite that file.

---

## Bottom line

- **Birdeye exists and works** in SyNexus local (and matching backup), but is **client-exposed**, **not on Vercel**, and **not wired into Alexis’s `BIRDEYE_API_KEY` provider**.  
- **Alexis’s unique live crypto stack** that did not fully land in SyNexus secrets: **GMGN API**, local **Jupiter** (prod has it), unused **PumpPortal**, **Anthropic**, and Alexis **Birdeye server provider** (code-only).  
- **Helius + Jupiter are on Vercel production** and are the main chain/quote backend for Titan when deployed.  
- **SyNScan** runs primarily on **keyless GoPlus (+ CoinGecko)** today and is available to Alexis veto / paper paths.  
- Consolidation = **serverize Birdeye under one key**, **reuse Vercel Helius/Jupiter**, **optional read-only GMGN**, keep signing keys out of the web app.
