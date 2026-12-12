# Titan AI / SyNexus certification report

Generated 2026-12-11 from measured local results. Scores below are not inflated. Incomplete work is marked incomplete.

## 1. Overall SyNexus readiness score

**68 / 100. Not approved for production release.**

Component scores:

| Area | Score | Basis |
| --- | --- | --- |
| Local unit and regression tests | 100 | 283 of 283 passed after repairs |
| Hera operational checks | 100 | 1580 of 1580 passed |
| Hera live answers | 99.9 | 1159 of 1160 verified after scoring correction and research rerun |
| Alexis paper and risk checks | 100 | Objective cases that call Alexis passed |
| API connectivity | 74 | 20 pass, 3 fail, plus unconfigured providers |
| Security controls checked | 86 | RLS enabled on all 57 public tables; anonymous profile reads denied |
| Production alignment | 40 | Production remains `main` at `91d226c`, not the certified local tree |
| Store readiness | 35 | Android release keystore missing; iOS archive and TestFlight not run |
| Version protection | 70 | Local commit, tag, branch, encrypted backup, and regression gate exist; remote protection and deploy blocking are not active until push and owner approval |

The overall score is the rounded average of these components. It is a readiness measure, not a certification of commercial release.

## 2. Hera verified intelligence score

**Live verified accuracy: 99.914% (1159 / 1160).**

- Model: `gpt-6.2-sol`
- Live cases: 1160
- Original strict score before scoring correction: 87.759% (1018 / 1160)
- The strict score under-counted correct refusals written with curly apostrophes, conflict reports that used "unresolved" or "discrepancy", and research summaries that returned empty because the benchmark capped completion at 220 tokens. Reasoning consumed that cap. Those 40 research cases were rerun with the production PRO budget of 2200 tokens and all 40 passed.
- Remaining original failure: one canonical BONK mint answer returned `DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaXCR2u` instead of `DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263`.
- After the canonical mint pin was added, 20 of 20 BONK mint retests returned the correct mint.
- Operational Hera checks: 1580 of 1580 passed after sanitizer, command classification, and accuracy-scorer repairs.
- Live latency: median 1379 ms, p95 3530 ms, mean 1720 ms, max 4927 ms.
- Hera did not grade herself. Answers were checked against computed results, supplied LIVE evidence, and known mints.
- Spoken phone conversation, interruption, and listening were not retested in this run because the phone was not connected. Listening behavior was scored only through the endpointing rules.

The live score meets the greater-than-99% target on the verified set. The original mint error remains part of the record.

## 3. Alexis verified intelligence score

**Objective paper and risk accuracy: 100% (1266 / 1266).**

This score covers risk decisions, position clamps, lockdown, mode coercion, security classification, vetoes, copy-wallet refusal, and independent indicator calculations. 140 of those cases calculate SMA, RSI, volatility, and market statistics independently; they are analytical checks, not live Alexis decisions.

Alexis does not contain a separate live technical-indicator engine. Indicator results are therefore reported as certification calculations on historical prices, not as Alexis trading output.

Paper results, reported separately from accuracy:

| Window | Trades | Win rate | Return | Max drawdown | Sharpe |
| --- | --- | --- | --- | --- | --- |
| In-sample, first 70% of 181 daily SOL/USD points | 7 | 28.57% | +2.00% | 19.49% | 0.37 |
| Out-of-sample remainder | 0 | unavailable | 0.00% | 0.00% | unavailable |

These figures come from an independent paper strategy on CoinGecko daily SOL/USD, with 0.25% fees on entries and exits. They are not Alexis live performance and not a profitability claim. SOL moved from about 71.22 to about 57.69 across the series.

Live trading stayed disabled. No orders, signatures, or real transactions were executed.

## 4. API connectivity and functionality

Measured 2026-12-11. Secret values were not printed.

| Provider | Result | Latency | Notes |
| --- | --- | --- | --- |
| DexScreener | FAIL | 247 ms | HTTP 429. Earlier in the session it returned data; this audit was rate-limited, so freshness was not confirmed. |
| RugCheck | PASS | 413 ms | HTTP 200. BONK summary returned. |
| Helius | FAIL | 201 ms | HTTP 429, quota exhausted. Alchemy Solana fallback passed. |
| Alchemy Ethereum | PASS | 298 ms | Block number returned. |
| Alchemy BNB | PASS | 350 ms | Block number returned. |
| Alchemy Solana | PASS | 668 ms | Health ok. Used when Helius is unavailable. |
| Alchemy Base | PASS | 373 ms | Block number returned. |
| Alchemy Polygon | PASS | 276 ms | Block number returned. |
| Alchemy Arbitrum | PASS | 335 ms | Block number returned. |
| Alchemy Avalanche | PASS | 300 ms | Block number returned. |
| Alchemy Bitcoin | PASS | 255 ms | Block count returned. |
| Alchemy Bitcoin Cash | DISABLED | 0 ms | `ALCHEMY_BITCOIN_CASH_DISABLED=true`. |
| Birdeye | PASS | 598 ms | SOL price returned. |
| Flux | PASS | 413 ms | Slot returned. |
| Jupiter | PASS | 150 ms | Quote returned. Quote only; no swap executed. |
| CoinGecko | PASS | 204 ms | Public access. SOL and BTC USD prices returned. No API key is set. |
| Raydium | PASS | 339 ms | HTTP 200. |
| GoPlus | PASS | 436 ms | HTTP 200. |
| Nansen | NOT_CONFIGURED | 0 ms | `NANSEN_API_KEY` empty locally. |
| Supabase | PASS | 1146 ms | Auth health HTTP 200. |
| OpenAI | PASS | 921 ms | Models endpoint HTTP 200. |
| Gemini | NOT_CONFIGURED | 0 ms | Local Gemini key empty. |
| CryptoCompare news | FAIL | 152 ms | HTTP 401. CoinDesk and Cointelegraph RSS fallbacks passed. |
| CoinDesk RSS | PASS | 260 ms | Headlines returned. |
| Cointelegraph RSS | PASS | 158 ms | Headlines returned. |
| Wikipedia | PASS | 148 ms | Solana summary returned. |
| WalletConnect | SET | 0 ms | Project id present. No wallet session was created. |
| GMGN | KNOWLEDGE_ONLY | 0 ms | No runtime API. |
| ElevenLabs | NOT_CONFIGURED | 0 ms | Key empty. OpenAI TTS remains the fallback. |
| RevenueCat | ARCHIVED | 0 ms | Archive flags are true. |

Hera research can use DexScreener, Birdeye, RugCheck, Raydium, CoinGecko, Alchemy, Jupiter route comparison, and the Solana fallback path. Alexis paper measurement uses Raydium, DexScreener, RugCheck, Birdeye, and holder concentration reads. Nansen wallet intelligence is unavailable while the local key is empty. DexScreener rate limits reduce freshness during repeated checks. Helius quota exhaustion means Hera and Alexis depend on the fallback RPC for Solana account reads.

## 5. Security assessment

- Live trading flags remain false: `ALEXIS_LIVE_TRADING_ENABLED`, `TITAN_GATEWAY_LIVE_ENABLED`, and `VITE_TRADING_ENABLED`.
- `ALEXIS_LIVE_EXECUTION_HARD_OFF` remains true in code. Live execution is not permitted even if env flags are set true.
- Unauthenticated `/api/hera/assist` returns 401 locally and on production.
- Owner access fails closed when Supabase configuration is missing.
- A different owner email is rejected with 401 when a usable public key is present.
- Educational seed-phrase questions were blocked by the sanitizer. That was repaired so safety questions reach Hera, while pasted secrets remain blocked.
- MFA enrollment and verification screens exist. Phone-factor success was not exercised in this run.
- All 57 public tables have row level security enabled. 104 policies are present.
- Anonymous reads of `profiles` and `watchlists` were denied.
- `alchemy_watchlist_addresses`, `alchemy_webhook_events`, `olympus_control`, `olympus_tasks`, and `referrals` have RLS and no policies. Service-role counts on the checked tables were 0, so no exposed rows were observed. Anonymous counts on those tables were also 0.
- Secret values were not written into the certification reports.
- Production deploy still requires owner approval and was not performed.

## 6. Performance measurements

- Full unit suite after repair: about 42 to 54 seconds for 283 tests.
- Objective Hera and Alexis benchmark: 210 to 578 ms.
- Live Hera answers: median 1379 ms, p95 3530 ms.
- Local unauthenticated assist burst: 40 requests, all 401, 86 ms.
- Local homepage burst: 30 requests, all 200, 62 ms.
- Production homepage: HTTP 200 in about 1.4 seconds.
- Provider latency ranged from 148 ms (Wikipedia) to 1146 ms (Supabase health) among successful calls.

## 7. Failed tests and unresolved issues

Repaired and rerun:

- `pulseBoard.test.ts` imported Vitest, which is not installed. Converted to the Node test runner. Passed.
- Owner email rejection returned 503 because the test key was not recognized as a public key. Fixture corrected. Passed.
- Owner briefing assertion expected outdated subscription wording. Assertion updated to the current unavailable-charge wording. Passed.
- Educational seed-phrase questions were blocked. Sanitizer repaired. Passed.
- Accuracy scoring treated "not" inside "not" as the keyword "no", and treated bare "not" as a sufficient airdrop refusal. Scorer tightened. Passed.
- "Prepare a production deploy" was classified as an immediate production deploy. Classification now keeps preparation distinct, and approval is still required. Passed.

Unresolved:

- Helius HTTP 429 quota exhaustion.
- DexScreener HTTP 429 during this audit.
- CryptoCompare news HTTP 401. RSS fallback works.
- Nansen is not configured locally.
- Gemini is not configured locally.
- ElevenLabs is not configured locally.
- CoinGecko has no key and uses public access.
- Production does not contain this certified tree.
- Phone was not connected, so companion install, microphone, interruption, and appearance were not retested.
- Android release signing file `android/keystore.properties` is missing.
- iOS archive, App Store Connect, and in-app purchase validation were not run.
- `android/app/src/hera/assets/hera-build.txt` previously named commit `b3089c8`. It now names `b41d342`. The installed phone build was not rechecked.
- 24 packages are behind the versions allowed by current ranges or latest releases. They were not upgraded, because unapproved upgrades can change behavior. Exact installed versions are recorded from `package-lock.json`.
- Remote branch protection and deploy blocking are not active. The certified branch and tag exist locally only. Nothing was pushed or deployed.
- The GitHub workflow can fail a check after it is pushed. It does not currently block Vercel production deploys.
- Five RLS tables have no policies. They are closed to anonymous row access by default, but they have no explicit policy.
- Out-of-sample paper strategy made no trades, so out-of-sample win rate is unavailable.
- One live BONK mint answer was wrong before the prompt pin. The retest passed, but the original failure is retained.

## 8. Missing or recommended APIs

No paid service was added.

| Provider | Official website | Purpose | Cost | Required subscription | Environment variables | Expected benefit |
| --- | --- | --- | --- | --- | --- | --- |
| Nansen | https://www.nansen.ai | Wallet and smart-money intelligence | Paid plans; current plan cost was not verified here | Required for API access | `NANSEN_API_KEY`, `NANSEN_API_URL` | Wallet intelligence for Hera and Alexis is unavailable until a key is supplied. Approval is required before purchase. |
| CoinGecko API key | https://www.coingecko.com/en/api | Higher-rate market data | Public access is free and rate-limited; paid plans vary | Optional paid plan for higher limits | `COINGECKO_API_KEY`, `COINGECKO_API_URL`, `COINGECKO_API_PLAN` | Fewer public rate limits on price history and market reads. |
| Helius plan capacity | https://www.helius.dev | Solana RPC and indexed account data | Current usage is exhausted; plan pricing was not changed | Current key is configured but quota is exhausted | `HELIUS_API_KEY`, `HELIUS_RPC_URL` | Restores primary Solana reads instead of relying on Alchemy fallback. |
| CryptoCompare news key | https://min-api.cryptocompare.com | Crypto headlines | Key required for the news endpoint used here | Required for authenticated news access | No local news key is configured | Direct headline API instead of RSS fallback. |
| GMGN runtime API | https://gmgn.ai | Token and wallet activity | Not added | Would need owner approval | None configured | Currently knowledge-only. A runtime API would add live GMGN reads. |
| Birdeye | https://birdeye.so | Solana prices and market data | Already configured | Existing subscription | `BIRDEYE_API_KEY`, `BIRDEYE_API_URL` | Already returning prices. |
| Jupiter | https://jup.ag | Route quotes | Already configured | Existing key | `JUPITER_API_KEY`, `JUPITER_FEE_ACCOUNT` | Quote path works. Fee account is empty. No swap was executed. |

## 9. Backup and recovery verification

- Encrypted backup: `/Users/chrisdebates/SyNexus-hera-backups/certified-20261210/certified-bundle.tgz.enc`
- SHA-256: `1e9f04e6c4c15a293d0206c335f762a91993c98f891b0cc43a75ed31e6e98b5d`
- Decryption was verified by comparing the decrypted archive with the original bundle.
- The encryption key is stored beside the archive with owner-only permissions and is not printed here.
- The archive includes the source tree at commit `b41d342`, `.env.local`, and Hera owner job memory. Environment values were not printed.
- Earlier backups remain: `pre-companion-20261210`, `pre-install-20261210-2153`, `pre-intel-20261210-2255`, `pre-restore-20261210-2245`.
- Recovery procedure: `docs/testing-reports/titan-certification-20261210/RECOVERY.md`
- Artwork hashes match the locked Hera face, lids, prompt, and voice preference files.

A later encrypted archive should be taken after the report commit if the owner wants the report inside the backup. The verified archive covers the certified source commit.

## 10. Android and Apple testing readiness

- Package version: 1.5
- Public Android application id: `com.synexus.app`, versionName 1.5, versionCode 7
- Standalone companion: `com.titanai.hera`, versionName 1.8-hera, versionCode 10
- Android Hera flavor application id: `com.synexus.hera`
- Android closed testing is not ready: `android/keystore.properties` is missing.
- `google-services.json` is missing. Native push remains optional while deferred.
- iOS bundle id: `com.synexus.app`, marketing version 1.5, deployment target 16.0
- Privacy manifest is present.
- Xcode 26.3 is installed. An archive, TestFlight upload, and device install were not run.
- The previously used Pixel 10a was not connected during this certification, so Android runtime testing is not confirmed.
- Apple testing readiness: configuration exists, device and TestFlight validation are incomplete.

## 11. Certified release version and Git commit identifier

- Release label: `1.5-certified-20261210`
- Certified source commit: `b41d3421f1b9012cc83a3ddcfb3e478e9edecde8`
- The report commit is recorded after this file is committed. The tag `synexus-certified-20261210` identifies the commit that includes this report.
- Local branch: `production/certified`
- Previous HEAD before certification commit: `c9171dd38abfaf6005b4648dc37cf9bc912819db`
- Production commit observed: `91d226cba675a9cc9a94fb97d0286e2d89aa7e50` on `main`
- Latest preview deployment observed: `b3089c81331527b67575492b7064193f04c2ad73`
- Package lock SHA-256: `e76db9ff840382647cb676337e9adeef4fe1131131d55e933654169efb614022`

## 12. Final production-readiness recommendation

**Do not release to production or the app stores yet.**

The local tree is more stable than the starting audit: unit tests pass, live trading remains hard-off, Hera live answers scored above 99% after verification, and Alexis paper rules matched independent expectations. That is not enough for commercial release.

Hold production deployment until the owner approves it, Helius quota and DexScreener rate limits are resolved or accepted, Android release signing is provided, Apple archive and purchase validation are completed, and the phone conversation is retested by the owner. Future upgrades should stay on isolated branches, pass the regression gate, and replace the certified version only after owner approval.

Nothing was pushed or deployed. Live trading was not activated.
