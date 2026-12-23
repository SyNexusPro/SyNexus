# TITAN AI — FINAL INTELLIGENCE, API & WIRE INTEGRATION AUDIT

**Generated:** 2026-12-18T07:25:00Z (2026-12-18 01:25 CST)  
**Branch:** `feat/titan-master-execution` (built forward on `SYNEXUS-LOCKED-BASELINE-V1`)  
**Live Trading Status:** `ALEXIS_LIVE_EXECUTION_HARD_OFF = true` (real-money execution permanently disabled)  
**External Actions Taken:** None during this audit pass (no merge to `main`, no Vercel Production deploy, no Apple upload)  
**Raw Evidence Artifacts:**
- `docs/testing-reports/final-intelligence-wire-audit-20261218/BASELINE_PROBE.json`
- `docs/testing-reports/final-intelligence-wire-audit-20261218/POST_REPAIR_VERIFICATION.json`
- `docs/testing-reports/final-testflight-cert-20261217/HERA_1000_EXAM_RESULTS.json`
- `docs/testing-reports/alexis-risk-opt-20261216/paper-24h-net-trail/STATUS.md`

---

## 1. Complete Provider Integration Matrix

> Every verdict below is grounded in live HTTP / RPC responses captured on **2026-12-18** (free-tier compliant; zero credits purchased; zero credentials exposed).

| Provider | Auth Status | Endpoint Test Result (Live) | Data Freshness | Hera Utilization | Alexis Utilization | SynScan Utilization | Wire Utilization | Rate-Limit Status | Fallback Coverage | Verdict |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Shyft Solana RPC** | Keyed (`SHYFT_API_KEY` / `SHYFT_RPC_URL`, local + Vercel Prod) | `getSlot` HTTP `200`, slot `482916491`; `getAccountInfo` LIVE in `crossVerify` | **LIVE** (real-time slot) | `market_cross_verify`, `intelSources`, `providerLayer` | Spotter (`shyft:live`), mint reads, signatures | Solana mint authority reads | Not used | Healthy (15s RPC cache + in-flight dedupe) | FluxRPC → Alchemy Solana → public Solana RPC | **PASS** |
| **FluxRPC Solana** | Keyed (`FLUX_RPC_URL` / `FLUX_API_KEY`, local + Vercel Prod) | `getSlot=482886462` HTTP `200` | **LIVE** | `market_cross_verify`, `providerLayer` | Spotter (`flux:live`), Solana fallback #2 | Secondary Solana RPC | Not used | Healthy | Alchemy Solana → public Solana RPC | **PASS** |
| **Alchemy (9 Mainnets)** | Keyed (`ALCHEMY_API_KEY` + per-chain URLs) | **9/9 mainnets LIVE**: ETH `26655652`, Base `71937374`, Polygon `99248218`, BNB `140022854`, Avalanche `103435256`, Arbitrum `534397826`, Solana `482916501`, BTC `980639`, BCH `982234` (3,149ms total) | **LIVE** | `alchemy_intel`, wallet/EVM briefs, `providerLayer` | EVM wallet briefing + Solana RPC fallback #3 | EVM metadata & Solana fallback | Not used | Healthy (cached) | Shyft / Flux (Solana); DexScreener (EVM market) | **PASS** |
| **Birdeye** | Newly rotated `BIRDEYE_API_KEY` (server-only; `VITE_BIRDEYE_API_KEY` removed from client) | `/defi/price` SOL HTTP `200` (`$55.64`, 761ms) | **LIVE** / CACHED | `market_cross_verify`, `providerLayer` | Spotter (`birdeye:cached`), cross-verify price agreement | Price cross-check | Not used | Healthy | DexScreener + Raydium + CoinGecko | **PASS** |
| **DexScreener** | Public API (no key required) | BONK pair HTTP `200` (`$0.000001918`, 229ms) | **LIVE** / CACHED | `market_cross_verify`, symbol resolver, `providerLayer` | Spotter (`dexscreener:live`), paper market | Primary DEX pair liquidity/price | Not used | Healthy | Birdeye + Raydium + GeckoTerminal | **PASS** |
| **GeckoTerminal** | Public API (no key required) | Solana WSOL token HTTP `200` | **LIVE** | Market fallback (`intelSources`) | Fallback market quotes | Fallback pair verification | Not used | Healthy | DexScreener + Birdeye | **PASS** |
| **Raydium API v3** | Public API (`RAYDIUM_API_URL`) | BONK price HTTP `200` (`$0.000001915`, 370ms) | **LIVE** / CACHED | `market_cross_verify`, `providerLayer` | Spotter (`raydium:cached`), pool depth | Liquidity cross-check | Not used | Healthy | DexScreener + Jupiter | **PASS** |
| **Jupiter (Pro + Lite)** | Keyed (`JUPITER_API_KEY`) + Lite public quote | Pro `/tokens/v2/search?query=SOL` HTTP `200`; Lite quote HTTP `200` | **LIVE** | `providerLayer`, route quotes | Spotter (`jupiter:live`), route round-trip loss | Sell-route / honeypot test | Not used | Healthy | Raydium + DexScreener | **PASS** |
| **RugCheck** | Public + keyed (`RUGCHECK_API_KEY` / `RUGCHECK_SHIELD_KEY`) | BONK summary HTTP `200` | **LIVE** | `market_cross_verify`, `providerLayer` | Spotter (`rugcheck:live`), Challenger screen | Solana risk assist (`buyGate`) | Not used | Healthy | GoPlus + Shyft mint authority | **PASS** |
| **GoPlus Security** | Keyed (`GOPLUS_API_KEY` / `GOPLUS_API_SECRET`) | `assessSwap(BONK)` authenticated reading HTTP `200` (1,144ms) | **LIVE** | `providerLayer`, security checks | Spotter (`goplus:live`), Challenger security gate | Primary Solana & EVM fail-closed screen | Not used | Healthy | RugCheck + Shyft mint reads (fail-closed if missing) | **PASS** |
| **CoinGecko** | Keyed (`COINGECKO_API_KEY` demo header) | `/simple/price` & `/ping` HTTP `200` (with demo header; unauthenticated `/ping` hit 429 — fixed in `providerLayer.ts`) | **LIVE** | `intelligenceRouter` token price, `providerLayer` | Historical reference / majors | Reference market cap | Pulse Wire 24h movers | Demo-tier quota (header now sent) | Pyth + DexScreener + Birdeye | **PASS** |
| **Pyth (DouroLabs)** | Keyed (`PYTH_API_KEY`, `PYTH_API_URL`) | `SOL/USD = $55.64` (`2026-12-18T00:00:00Z`) HTTP `200` | **LIVE** | `pyth_price`, `venue_desk`, majors research | Oracle reference | Not used | Not used | Healthy | CoinGecko + Birdeye + DexScreener | **PASS** |
| **DefiLlama** | Public API (`DEFILLAMA_API_URL`) | `/v2/chains` + Solana TVL HTTP `200` | **LIVE** | `defillama_tvl`, `market_cross_verify` | Macro/TVL context | Not used | Pulse Wire Solana TVL note | Healthy | CoinGecko / DexScreener | **PASS** |
| **Alternative.me Fear & Greed** | Public API | Live reading `10 (Extreme Fear)` as of `2026-12-18` HTTP `200` | **LIVE** | Sentiment queries in `intelligenceRouter` | Macro sentiment fallback | Not used | Not used | Healthy | Fail-closed `UNAVAILABLE` | **PASS** |
| **Arkham Intelligence** | Keyed (`ARKHAM_API_KEY`, `ARKHAM_API_URL`) | Search `q=binance` + address attribution HTTP `200` | **LIVE** | `arkham_intel`, wallet entity labels | Spotter (`arkham:live`), `buildAlexisBriefing` | Optional entity context | Not used | Healthy | Alchemy (EVM) / fail-closed | **PASS** |
| **OpenAI (Chat + Realtime `marin`)** | Keyed (`OPENAI_API_KEY`) | `/v1/models` HTTP `200`; `gpt-4o` live chat HTTP `200`; `gpt-realtime-2.1` + `marin` HTTP `200` (994ms, 0 retries) | **LIVE** | Core Hera reasoning + Realtime voice | Not used directly (deterministic pipeline) | Not used | Ask `@Hera` on Wire posts | Healthy (5m unavailable-model cooldown) | `gpt-4o` recovery fallback | **PASS** |
| **Supabase (DB + Auth + RLS)** | Keyed (`SUPABASE_URL`, anon, service role) | Live queries + 12/12 two-account RLS & AAL2 test PASS | **LIVE** | Memory, Wire DB reads, auth | Customer-isolated paper tables | Watchlist AAL2 storage | `community_wire_items` & social posts | Healthy | Fail-closed on unavailable | **PASS** |
| **Langfuse** | Keyed (`LANGFUSE_PUBLIC_KEY` / `SECRET_KEY`) | `/api/public/health` HTTP `200` | **LIVE** | Trace observability | Trace observability | Not applicable | Not applicable | Healthy | Fail-soft (non-blocking) | **PASS** |
| **Wire RSS Feeds (7 feeds)** | Public RSS (server-side) | **7/7 HTTP `200`**: Cointelegraph (30), Decrypt (35), CoinDesk (15), Bitcoin Magazine (10), BBC World (29), NYT World (57), BBC Business (52) → **47–48 unique HTTPS articles** after dedupe/filter | **LIVE** (10 FRESH ≤6h, 37 RECENT ≤48h, 0 STALE) | `newsHeadlines()` with publisher + timestamp | `buildAlexisNewsRiskBrief()` (cached, untrusted-data framed) | Not applicable | Primary `/api/wire/news` + Wire desk bots | Healthy (90s TTL cache + in-flight dedupe) | 7 independent feeds + 30m stale fallback | **PASS** |
| **Santiment** | Keyed (`SANTIMENT_API_KEY`) | `X-Api-Key` HTTP `429 Rate Limit Reached` | **UNAVAILABLE** (rate-limited) | Fails fast (`UNAVAILABLE`), never fabricates | Fails fast (`UNAVAILABLE`) | Not used | Not used | **RATE-LIMITED (429)** — breaker open, 90s sleep removed | DefiLlama TVL + Alternative.me Fear & Greed | **PARTIAL** (degraded upstream; fail-closed verified) |
| **Coinalyze** | Keyed (`COINALYZE_API_KEY`) | `/exchanges` & `/funding-rate` HTTP `404` from Coinalyze nginx | **UNAVAILABLE** | Fails fast with 2m circuit breaker + dedupe | Fails fast (`UNAVAILABLE`) | Not used | Not used | **UPSTREAM 404** — breaker added | Spot volume/liquidity via DexScreener/Birdeye | **PARTIAL** (upstream 404; fail-closed verified) |
| **CryptoCompare News** | Unkeyed (`CRYPTOCOMPARE_API_KEY` absent) | Unauthenticated endpoint HTTP `401` | **NOT_CONFIGURED** | Skipped unless keyed (no wasted 401s) | Skipped unless keyed | Not applicable | Replaced by 7 live server RSS feeds in `/api/wire/news` | N/A | 7 live RSS feeds (`WIRE_RSS_FEEDS`) | **NOT APPLICABLE** (optional; superseded) |
| **Helius** | **INTENTIONALLY DISABLED** (`HELIUS_DISABLED = true`; removed from `.env.local`, still listed in Vercel Prod env) | Zero requests sent; `probeHelius` returns `not_configured` | **DISABLED** | Reported honestly as disabled; zero calls | Spotter `helius:missing`; zero calls | Replaced by Shyft → Alchemy | Not used | N/A | **Replaced by Shyft → FluxRPC → Alchemy Solana → public RPC** | **PASS** (cleanly removed as dependency) |
| **Nansen** | **INTENTIONALLY DISABLED** (`NANSEN_DISABLED = true`; still listed in Vercel Prod env) | Zero requests sent; briefs return `NOT_CONFIGURED` | **DISABLED** | Reported honestly as disabled; zero calls | Spotter `nansen:missing`; zero calls | Not used | Not used | N/A | RugCheck + GoPlus + Arkham + Birdeye + DexScreener | **PASS** (cleanly disabled) |
| **ElevenLabs** | `ELEVENLABS_API_KEY` empty | `not_configured` | **NOT_CONFIGURED** | Optional fallback only; Hera uses OpenAI Realtime `marin` | Not applicable | Not applicable | Not applicable | N/A | OpenAI Realtime (`marin`) | **NOT APPLICABLE** |
| **CoinMetrics / FRED** | Not integrated | Not integrated | **NOT_CONFIGURED** | Reported `NOT_CONFIGURED` | Not used | Not used | Macro Wire uses BBC Business + crypto RSS | N/A | DefiLlama + RSS macro feeds | **NOT APPLICABLE** |

### Vercel Production Environment Findings (Action Items Before/At Production Sync)
Audited via `vercel env ls production` (names only, zero values printed):
- **CRITICAL MISSING SECRET:** Both `CRON_SECRET` and `TITAN_EVENT_SECRET` are **absent** in Vercel Production. Because `lib/server/cronGuard.ts` fails closed in production when unset, `/api/cron/wire-desk` (and all 8 scheduled crons in `vercel.json`) return **HTTP 401**, which froze `community_wire_items` at `2026-11-25` (23 days stale).
- **Typos / Duplicate Env Vars in Vercel Production to clean up:**
  - `ALCHEMY_EHT_RPC_URL` (typo for `ALCHEMY_ETH_RPC_URL`; code falls back via `ALCHEMY_API_KEY`, but clean up).
  - `ALCHEMY_ARB_RPC_URL` (code uses `ALCHEMY_ARBITRUM_RPC_URL`).
  - `GPLUS_API_SECRET` (typo duplicate alongside `GOPLUS_API_SECRET`).
  - `VITE_SOLONA_RPC_URL` (typo for `VITE_SOLANA_RPC_URL`).
  - `sba_63bcb7d7c2243184d3a6bd4c10a92b0ffad70622` (appears to be a pasted token entered as an env var name — delete from Vercel).
  - Stale/disabled keys still listed in Vercel Production: `HELIUS_API_KEY`, `HELIUS_RPC_URL`, `NANSEN_API_KEY`, `NANSEN_API_URL`, `Gemini_API_Key`, `ALCHEMY_ROBINHOOD_RPC_URL`.
  - Confirm newly rotated `BIRDEYE_API_KEY` is synced to Vercel Production (and remove any `VITE_BIRDEYE_API_KEY`).

---

## 2. Hera Intelligence Verification — **PASS**

- **Live Multi-Provider Tool Verification (`POST_REPAIR_VERIFICATION.json`, 2026-12-18):** **10 / 10 PASS** across Solana cross-verify (`DexScreener=LIVE`, `SolanaRPC=LIVE` via Shyft, `Birdeye=LIVE`, `RugCheck=LIVE`, `Raydium=LIVE`, `DefiLlama=LIVE`), Pyth oracle (`SOL/USD`), EVM wallet (`Alchemy` + `Arkham`), DefiLlama TVL, Alternative.me Fear & Greed (`10 / Extreme Fear`), live Wire news with publisher & timestamps, Sentinel health, Alexis oversight, disabled-provider honesty (`Nansen`/`Helius` disabled + `Shyft` live), and deterministic Aegis headroom math.
- **Live OpenAI Model Interpretation (`gpt-4o`, actual tool outputs injected):** **4 / 4 PASS** (`hera_live_sol_price_security` 3,092ms, `hera_live_wire_news` 1,434ms, `hera_live_sentiment` 893ms, `hera_disabled_honesty` 1,142ms) — verified source attribution, timestamps, refusal to claim safety, refusal to quote outdated DB rows over live Wire RSS, and honest disabled-provider refusals.
- **1,000-Question Intelligence Benchmark (`HERA_1000_EXAM_RESULTS.json`, 2026-12-18T03:19:48Z):**
  - **999 / 1,000 = 99.90% PASS** (exceeds 99.00% target; 0 errors; **128 distinct live cryptocurrencies tested** — 120 CoinGecko + 10 DexScreener Solana tokens; mean latency 1,233ms, p50 1,087ms, p95 2,495ms).
  - **Separate Unseen 200-Question Validation:** **200 / 200 = 100.00% PASS** (50 additional unseen CoinGecko page-2 coins, 40 math, 40 security, 40 platform).
- **Protected Voice & Companion Surfaces:** `scripts/verify-hera-companion-protected.mjs` **PASS (18 / 18 hashes intact)**; `marin` voice, personality, and wake surfaces untouched.

---

## 3. Alexis & Olympian Armies — **PASS (Integration & Safety) / FAIL (Strategy Profitability → Paper Only)**

- **Live End-to-End Integration (`POST_REPAIR_VERIFICATION.json`, 2026-12-18):**
  - `buildAlexisBriefing` + `scanMint(BONK)` completed in **303ms** with shared cache hits (`raydium:cached`, `birdeye:cached` — zero duplicate upstream calls).
  - Confirmed live data flowing through Alexis: DexScreener, Birdeye, Raydium, Shyft (`shyft:live`), Flux (`flux:live`), RugCheck, GoPlus, Jupiter, Holders, Arkham, and now **Wire/News Risk (`buildAlexisNewsRiskBrief`)** with untrusted-data framing.
  - Confirmed `helius:missing` and `nansen:missing` (disabled, zero calls).
  - Confirmed stale-data rejection: 1-hour-old market evidence was immediately blocked (`state: "FROZEN"`, `rejection: "Market data is stale."`, `liveSubmitted: false`).
  - Confirmed `ALEXIS_LIVE_EXECUTION_HARD_OFF = true`, Challenger non-overridable veto, and Aegis 50% hard wallet cap (`npm run test:olympus-phase4`: **32 / 32 PASS**).
- **Latest 24-Hour Paper-Trading Results (`paper-24h-net-trail/STATUS.md`, ended 2026-12-18T03:32Z):**
  - Book: `~$1,000` (`18.103 SOL @ $55.24`), 719 cycles, 1,438 spotter scans, 3 fills, 1,435 skips, 0 errors, 0 open at end.
  - Realized closed outcomes: **1 priced close** (0 wins, 1 loss; win rate `0.00%`; net `-0.033712 SOL` / `-3.7245%` via 4-bar fast-SMA trend exit; realized max drawdown `0.1862%`; estimated fees `0.004526 SOL`, slippage `0.001810 SOL`).
  - Historical 12-asset walk-forward study (`ADJUST_ALEXIS_12ASSET_STUDY.json`): dynamic V4 stop/trail improved unseen 2026 holdout loss (`-$25.90 → -$16.47`), win rate (`24.67% → 34.44%`), and drawdown (`3.64% → 2.68%`), but **no variant is profitable on unseen 2026 holdout yet** → remains strictly paper-only.

---

## 4. The Wire & News Feed — **PASS (Local/Code Repaired) / PARTIAL (Live Prod Pending Deploy + `CRON_SECRET`)**

### Defects Found & Repaired in This Audit
1. **Production `/news` broken in browsers (CryptoCompare 401 + browser RSS CORS):** Replaced browser-side CryptoCompare/RSS fetching with centralized server endpoint **`GET /api/wire/news`** (`api/_routes/wire/news.ts`, wired in `api/gateway.ts` & `vite.config.ts`) serving all 7 live RSS feeds (`47–48` unique HTTPS articles across `crypto`, `security`, `macro`, `world`), cached (90s TTL + 30m stale fallback) with in-flight deduplication. Works identically on web and Capacitor iOS (which targets `https://www.synexus.pro`).
2. **Fabricated freshness on missing timestamps:** Fixed `formatNewsTime(0)` in `src/lib/cryptoNews.ts` — previously displayed `"Just now"` for missing timestamps; now displays `"Time unavailable"`. Added explicit `FRESH` (≤6h), `RECENT` (≤48h), `STALE` (>48h), `UNKNOWN` classification.
3. **Missing spam/scam/malicious-link filtering, prompt-injection hardening & cross-feed dedupe:** Implemented in `lib/server/market/cryptoNewsFeed.ts` and `lib/server/wire/sources.ts` (`isSafeExternalNewsUrl` HTTPS-only + shortener/private-host blocklist, `isSpamOrScamHeadline`, `sanitizeUntrustedNewsText`, canonical URL UTM stripping + title-stem dedupe, >7-day stale exclusion).
4. **3x duplicate RSS requests per Wire desk run:** Refactored `collectWireCandidates()` in `lib/server/wire/sources.ts` to fetch `CRYPTO_FEEDS` once and share across `chain-wire`, `macro-wire`, and `shield-wire`.
5. **Missing clickable original-source links on Wire `PostCard`:** Updated `src/community/components/PostCard.tsx` to render a validated `https://` `<a target="_blank" rel="noopener noreferrer">Original source ↗</a>` link alongside the wallet safety warning.
6. **Stale Wire DB items quoted by Hera:** Updated `lib/server/hera/intelligenceRouter.ts` so `community_wire_items` rows older than 7 days are explicitly flagged as outdated rather than presented as recent news.
7. **NewsIntelligence UX controls:** Added category filter (`All beats`, `Crypto`, `Security`, `Macro`, `World`), impact filter, sort toggle (`Newest` / `Impact`), manual `Refresh` button, freshness badges, and optional publisher images (`src/pages/NewsIntelligence.tsx`).
8. **Production Wire DB root cause (Owner Action Required):** `community_wire_items` in Supabase has only 8 rows, latest from `2026-11-25`, because `CRON_SECRET` is missing in Vercel Production (`/api/cron/wire-desk` returns HTTP 401). Setting `CRON_SECRET` in Vercel Production + deploying this branch resolves live Wire desk publishing immediately.

---

## 5. Security, Mobile & TestFlight Readiness

### Simulated / Local Automated Verification (All **PASS** on 2026-12-18)
- **216 / 216 tests passed (0 failed)** across:
  - Wire & News engine + `crossVerify` + `coinalyze` + `apiReliability` + `nansen` + `helius` + `deterministicMath` + `intelligenceRouter` + `intel` + `wire/bots` + `companionRestoreGuards`: **65 / 65 PASS**
  - `npm run test:security-hardening`: **46 / 46 PASS**
  - `npm run test:olympus-phase4`: **32 / 32 PASS**
  - `npm run test:alchemy`: **29 / 29 PASS**
  - `npm run test:phase5-market`: **9 / 9 PASS**
  - `npm run test:phase1` (account delete, Apple IAP, Wire preserve): **35 / 35 PASS**
- **Guards:** Hera companion protected hashes (**18 / 18 OK**), SynScan naming guard (**PASS**), forward-only baseline gate (**PASS**).
- **Build & Bundle Check:** `npx tsc -b --force` (**0 errors**), `npm run build` (**PASS**), `npx cap sync ios` (**PASS**, 5 Capacitor plugins synced), **0 secrets in `dist/assets/*.js`**.

### Live Production Website Verification (`https://www.synexus.pro`, current deployed build)
- `/`, `/news`, `/markets`, `/community`, `/api/markets/pulse`, `/api/dashboard`: **HTTP 200** (note: `/api/wire/news` is local-ready and will go live on `www.synexus.pro` once merged & deployed).
- `/api/cron/wire-desk`: **HTTP 401** (expected without auth; currently also blocks Vercel's own cron until `CRON_SECRET` is added to Vercel Production).

### Mobile / iOS & TestFlight Readiness
- **iOS Unsigned Release Build + Store Validation:** **PASS** (`ios/App/App.xcodeproj`, Scheme `App`, `com.synexus.app`, v1.5 Build 3, Team `TYTQVK9B48`).
- **Signed Archive & TestFlight Upload:** **BLOCKED** on Apple Developer Portal setup (`com.synexus.app` explicit App ID, physical device UDID registration, distribution profile).
- **Physical iPhone QA:** **UNTESTED** (mic/voice `marin` barge-in, Face ID/Keychain, real iOS WebView Wire/News/Markets, APNs push).

---

## 6. Files Modified in This Audit Pass (Awaiting Owner Approval to Commit / Merge / Deploy)

- `lib/server/market/crossVerify.ts` — Solana RPC verification via Shyft/Flux/Alchemy while keeping Helius disabled.
- `lib/server/intelligence/providerLayer.ts` — Live probes for Shyft, Flux, Birdeye, Alchemy, GoPlus, and keyed CoinGecko; disabled labels aligned.
- `lib/server/market/coinalyze.ts` — Circuit breaker, in-flight deduplication, stale cache fallback.
- `lib/server/market/cryptoNewsFeed.ts` — Centralized, deduplicated, spam/scam/malicious-link filtered, prompt-injection sanitized news engine + `buildAlexisNewsRiskBrief()`.
- `lib/server/market/cryptoNewsFeed.test.ts` — 8 new unit tests (all PASS).
- `lib/server/wire/sources.ts` — Single shared crypto RSS fetch per run, safe-link/spam/stale filtering, canonical dedupe.
- `api/_routes/wire/news.ts` — New cached `GET /api/wire/news` endpoint.
- `api/gateway.ts` & `vite.config.ts` — Registered `/api/wire/news` and removed duplicate `/api/alexis/*` keys.
- `src/lib/cryptoNews.ts` & `src/pages/NewsIntelligence.tsx` — Switched to `/api/wire/news`, honest timestamps, category/impact/sort/refresh/freshness UI.
- `src/community/components/PostCard.tsx` — Clickable validated `https://` original-source link on Wire posts.
- `lib/server/hera/intelligenceRouter.ts` & `lib/server/hera/deterministicMath.ts` — Outdated Wire DB age check, Fear & Greed routing, explicit Helius/Nansen/Shyft status routing, natural Aegis headroom math phrasing.
- `lib/server/alexis/intelligence.ts` — Wired `buildAlexisNewsRiskBrief()` into `buildAlexisBriefing()`.
- `scripts/certification/final-api-wire-audit-probe.ts` & `scripts/certification/post-repair-integration-verify.ts` — Reproducible live audit probes.
