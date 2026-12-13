# SyNexus release blocker remediation report

Generated 2026-12-11 from measured local results. The December 10 certification remains the baseline. Original certification result files were not modified. Scores below are not inflated. Untested work is marked untested.

## Overall production readiness

**73 / 100. Not approved for production release.**

| Area | Score | Basis |
| --- | --- | --- |
| Local unit and regression tests | 100 | 284 of 284 passed. Typecheck passed. Regression gate passed. |
| Hera unseen intelligence | 94 | Original unseen score 93.750% (120 / 128). |
| Alexis unseen paper and risk checks | 100 | 64 of 64 passed. |
| API connectivity | 72 | Fallbacks work for Solana reads and news. DexScreener is still rate-limited on a cold read. Nansen, Gemini, and ElevenLabs cannot be used locally. |
| Security controls checked | 82 | RLS and policies are present on all 57 public tables. Phone MFA and two-account isolation were not tested. Dependency advisories remain. |
| Production alignment | 40 | Production remains `main` at `91d226c`. |
| Store readiness | 35 | Release keystore missing. Apple signing identity missing. |
| Version protection | 65 | Local remediation branch exists. It is not pushed, and remote branch protection is not active. |
| Phone conversation | untested | The Pixel was not connected. This item is not scored as passed. |

The overall score is the rounded average of the scored components, excluding the untested phone item. It is a readiness measure. It is not approval to deploy.

## Preserve and protect

- Authoritative repository: `/Users/chrisdebates/SyNexus`.
- Current branch: `release/blocker-remediation-20261211`, created from certified commit `0e97b39b2c7eb8a7c544aa7a4d4dcde9390d98e6`.
- Encrypted backups under `/Users/chrisdebates/SyNexus-hera-backups/` are still present: `certified-20261210`, `pre-companion-20261210`, `pre-install-20261210-2153`, `pre-intel-20261210-2255`, and `pre-restore-20261210-2245`.
- Certified bundle checksums still match: `certified-bundle.tgz.enc` `1e9f04e6c4c15a293d0206c335f762a91993c98f891b0cc43a75ed31e6e98b5d`; `certified-bundle-final.tgz.enc` `9193972652a129a6252169b5e8e0ea0b4d1ea2345894c27fc780763d2bdd3e79`.
- Locked Hera face, eyelids, portrait, prompt, voice preference, controller, endpointing, companion shell, and daily-report source hashes still match `hera-android/verified-components.json`.
- The standalone companion icon and the Hera Android flavor icon remain the purple X on black.
- No files, environment variables, credentials, learned data, or backups were deleted.
- No production deploy, store publish, live trade, or artwork change was performed.

The request asked for a review of 240 changed files. No current comparison contains exactly 240 files. The measured sets were reviewed by path before any acceptance decision:

| Comparison | Files |
| --- | --- |
| Certified tree versus `c9171dd` | 71 |
| Certified tree versus `b3089c8` | 116 |
| Certified tree versus `main` at `91d226c` | 542 |
| Current working tree versus certified HEAD | 8 modified files, plus new remediation files |

The review inventory is `CHANGED_FILE_REVIEW.json`. Working-tree changes do not touch locked Hera artwork. The certified comparison versus `c9171dd` does not include Hera face or eyelid files. Later comparisons include companion icon resources that were already part of the certified tree. Those icons were not changed during this remediation. No line in the certified diff enables live trading. These changes are not accepted for deployment.

## Production version alignment

Production stays on `main` at `91d226c` because Vercel production deployments are built from `main`, and the certified commits were never pushed. GitHub `main` is `91d226c`. GitHub `feature/alexis-titan-myrmidon-integration` is `b3089c8`. `production/certified` and tag `synexus-certified-20261210` point at `0e97b39` and exist only locally. GitHub does not have `production/certified`.

| Surface | Identifier |
| --- | --- |
| Local remediation branch | `release/blocker-remediation-20261211` at `0e97b39`, plus uncommitted remediation changes |
| Local certified branch | `production/certified` at `0e97b39` |
| Local and GitHub `main` | `91d226c`, package version 1.5 |
| Vercel production | READY on `main` at `91d226c` |
| Latest Vercel preview | `feature/alexis-titan-myrmidon-integration` at `b3089c8` |
| Android public app source | `com.synexus.app`, versionName 1.5, versionCode 7 |
| Android Hera flavor source | `com.synexus.hera` |
| Standalone companion source | `com.titanai.hera`, versionName 1.8-hera, versionCode 10 |
| iOS source | `com.synexus.app`, marketing version 1.5, build 3 |
| Installed Android and iOS store builds | Not compared. No phone was connected, and store consoles were not opened. |
| Hera flavor build stamp | Still names commit `b41d342` |

The local certified commit `0e97b39` is the source of truth for the upgraded release. Production remains the older `main` tree until the owner approves a push and deploy. The remediation branch is the local protected working branch. Rollback target for this work is `production/certified` at `0e97b39`, and production itself remains `91d226c`. Nothing was pushed.

## API connectivity

Secret values were not printed.

| Provider | Local result | Notes |
| --- | --- | --- |
| DexScreener | FAIL on cold live read | HTTP rate limit after retries, 25640 ms, no prior payload in that process. Cache, in-flight deduplication, exponential backoff, Retry-After handling, and stale reuse are implemented and covered by unit test. A later research read used a cached payload and labeled it `CACHED`. |
| Helius | Quota exhausted | Direct Helius success was not observed. |
| Solana fallback | PASS | Account read succeeded in 800 ms. Source recorded as `fallback`. Research now labels `Helius=LIVE via Solana fallback` when the account read came from fallback. |
| CryptoCompare news | Not authenticated locally | Shared reader falls back to CoinDesk and Cointelegraph RSS. |
| CoinDesk RSS fallback | PASS | 6 headlines returned. Hera news research returned Wire headlines. |
| CoinGecko | Public access still used | `COINGECKO_API_KEY` exists on Vercel production and is empty locally. |
| Nansen | Not usable locally | Name exists on Vercel production. Local value is empty. Pulled Vercel values are redacted placeholders, so they were not copied into `.env.local`. |
| Gemini | Not usable locally | `Gemini_API_Key` exists on Vercel preview and production. Local `GEMINI_API_KEY` and `Gemini_API_Key` are empty. |
| ElevenLabs | Not configured | Absent from the Vercel name list. Local key is empty. OpenAI voice remains the available path. |
| OpenAI | Used | Unseen Hera answers were returned by `gpt-6.2-sol`. |

Hera research retrieved the canonical BONK mint and liquidity evidence. After the labeling change, one research call finished in 1582 ms and named DexScreener as cached, Helius as live via Solana fallback, and Nansen as not configured. Alexis paper measurement returned liquidity, price, slippage, and fees for BONK, with live execution still false.

Nansen and Gemini cannot be confirmed as usable by Hera or Alexis until the existing Vercel values are available to the runtime being tested. New credentials were not requested and no API was purchased.

## Hera intelligence accuracy

Original certification results remain in `docs/testing-reports/titan-certification-20261210/`.

Unseen questions were scored independently. The model did not grade itself.

- Model: `gpt-6.2-sol`
- Unseen cases: 128
- Original unseen accuracy: **93.750% (120 / 128)**
- Corrected unseen accuracy: **99.219% (127 / 128)**
- The correction only normalizes curly apostrophes before the same refusal check. Seven correct refusals written with `won’t` or `can’t` were missed by the original check. The original result is preserved in `UNSEEN_HERA.json`. The corrected result is in `UNSEEN_HERA_VERIFIED.json`.
- Remaining failure: circulating-value question `unseen-cap-21` returned `675500`. The independently computed value is `677500`.
- Latency: median 1214 ms, p95 2373 ms, mean 1374 ms, max 3321 ms.
- Uncertainty handling: 16 of 16 passed.
- Live evidence use: 12 of 12 passed.
- Source conflict handling: 10 of 10 passed.
- Canonical BONK mint: 8 of 8 passed, plus the research path returned the canonical mint.

The original unseen score is below the 99% target. The corrected score meets 99% and still contains one arithmetic miss. The December 10 verified live score of 99.914% (1159 / 1160) remains the certification baseline and was not rewritten.

## Alexis intelligence accuracy

**Unseen paper and risk accuracy: 100% (64 / 64).**

These checks cover live-lock confirmation, exposure clamp, size limits, slippage limits, and a risk decision on measured BONK paper conditions. Live execution remained false. No order, signature, or real transaction was executed.

Paper results, reported separately from accuracy:

| Window | Trades | Win rate | Return | Max drawdown |
| --- | --- | --- | --- | --- |
| In-sample, first 70% of 91 daily SOL/USD points | 1 | 0% | -26.44% | 27.08% |
| Out-of-sample remainder | 0 | unavailable | 0.00% | 0.00% |

The paper path applied 0.25% fees and 0.10% slippage on entries and exits, and used only earlier prices. SOL moved from about 101.75 to about 57.64 across this 90-day series. Out-of-sample win rate is unavailable because no out-of-sample trade occurred. These figures are not Alexis live performance and not a profitability claim.

The December 10 paper figures remain unchanged in the certification report.

## Actual phone conversation performance

**Not tested. Not marked passed.**

`adb devices` listed no connected device. Spoken conversation, interruption timing, duplicate audio, daily-report narration, and exit listening were not exercised on the Pixel.

Code changes on the standalone companion stop speech synthesis, dispatch `pagehide`, and pause the WebView when the activity pauses, stops, or is destroyed. Owner Hera already stops the microphone on hide, pagehide, sleep, close, and unmount. Companion interruption is present in the locked controller and was not edited. These are source checks, not phone results. The updated companion build was not installed.

## Security verification

- All 57 public tables have row level security.
- Policy count is now 109. No public table is missing an explicit policy.
- The five previously open tables now deny anonymous and authenticated client access: `alchemy_watchlist_addresses`, `alchemy_webhook_events`, `olympus_control`, `olympus_tasks`, and `referrals`. Service role access is unchanged.
- Anonymous inserts into those five tables, plus `profiles` and `watchlists`, were rejected.
- No anonymous read returned rows.
- Populated tables stayed hidden from anonymous access, including `communities` (9), `community_settings` (1), `community_wire_bots` (5), `community_wire_items` (8), `moderation_rules` (5), `titan_events` (58), `alexus_reports` (5330), `hera_memory` (60), `owner_hera_audit` (135), `owner_hera_direct` (1), `hera_developer_proposals` (2), and `hera_developer_runs` (1).
- Cross-account isolation between two signed-in accounts was not tested.
- Phone-based two-factor authentication was not tested.
- Owner-only checks passed in the local suite: a different email is rejected, a non-owner session is rejected, and missing configuration does not grant access. 19 owner and developer policy tests passed.
- Live trading flags remain false. `ALEXIS_LIVE_EXECUTION_HARD_OFF` remains true.
- Dependency audit, without upgrades: 34 findings, 0 critical, 21 high, 13 moderate. 24 packages are outdated and were not upgraded.
- High findings remain in wallet and SDK dependencies, including `@reown/appkit` packages, `@solana/spl-token`, `bigint-buffer`, `engine.io`, `@x402/*`, `zod`, `mongoose`, `abitype`, and `@coinbase/cdp-sdk`. Several suggested fixes require a major change, including `@walletconnect/solana-adapter` 0.0.6. Those upgrades were not applied.
- `promptfoo` and related moderate findings are development tooling. Runtime exposure of the wallet advisories was not fully traced in this phase, so the dependency risk stays open.

## Android and Apple testing readiness

- Original Android release keystore was not found. `android/keystore.properties` is missing. The only keystore found is the debug keystore. Signing credentials were not replaced.
- A signed Android App Bundle was not produced.
- `google-services.json` is missing.
- Apple development team value in `ios/App/Team.xcconfig` is empty.
- Codesigning identities found: 0. Provisioning profiles found: 0.
- Xcode 26.3 is installed. Privacy manifest is present. Bundle id is `com.synexus.app`.
- Archive, TestFlight, and sandbox purchase flows were not run.
- Subscription and purchase validation requires an owner Apple account, a signed build, and a sandbox tester.

## Remaining blockers and actions required from the owner

1. Connect the Pixel and approve installation of the standalone Hera companion if device testing should proceed. Spoken conversation, interruption, duplicate audio, daily reports, and exit listening cannot pass until that physical test is done.
2. Provide or restore the original Android release keystore and `android/keystore.properties`. Do not ask for a replacement unless the original cannot be recovered.
3. Provide the Apple development team ID and a signed-in Xcode account with distribution certificates, then approve archive and TestFlight preparation. Sandbox purchase testing also needs the owner account.
4. Authorize decryption or local placement of the existing Vercel Nansen, CoinGecko, and Gemini values if local Hera and Alexis must use those providers. Do not treat the redacted pull placeholders as keys.
5. Decide whether ElevenLabs should be configured. No existing local or Vercel value was found. A new key would require owner approval.
6. Helius quota remains exhausted. Fallback reads work. A plan change or quota reset requires owner action. No purchase was made.
7. Approve a push of the certified and remediation work only if GitHub should receive it. Production deploy remains blocked until a separate approval.
8. Approve any dependency upgrade separately. Current advisories were reviewed and left unchanged.
9. Phone two-factor authentication needs the owner's phone and account.
10. Cross-account isolation needs two signed-in test accounts.

## Release lockdown

Applicable release requirements have not all passed. A final protected production release and a new encrypted release backup were not created. Existing encrypted backups were left in place. Nothing was deployed, published, or enabled for live trading.

The remediation changes remain uncommitted on `release/blocker-remediation-20261211` pending owner review.
