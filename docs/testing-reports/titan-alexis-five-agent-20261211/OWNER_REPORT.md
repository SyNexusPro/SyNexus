# Alexis five-agent intelligence upgrade — owner report

Date: 2026-12-11
Branch: `upgrade/alexis-five-agent-20261211`
Production deployment: not performed
Live trading: unchanged and hard-off
Apple and Android testing release: not modified in version, identifiers, or store configuration

## Baseline protection

- Secure backup: `/Users/chrisdebates/Documents/SyNexus-Baseline-20261211` (mode 700). Includes the working tree, Git directory, and `.env.local`. Secret values were not printed.
- Uncommitted work was saved in `uncommitted.patch` before the checkpoint.
- Baseline branch: `baseline/synexus-verified-20261211`
- Checkpoint commit: `aa2fd8baa667d7c347adefc7abcbbfa10aa153f0`
- Versioned tags: `baseline/synexus-verified-20261211` and `synexus-baseline-20261211`
- The credential-length file `docs/testing-reports/titan-ai-exam-20261208/ENV_LOCAL_BACKUP_KEYS_REDACTED.txt` was left uncommitted.
- Feature inventory: `docs/testing-reports/titan-alexis-five-agent-20261211/BASELINE_INVENTORY.json`
- Recorded versions: package 1.5; Android `com.synexus.app` versionCode 7 versionName 1.5; Hera companion `com.titanai.hera` versionCode 10 versionName 1.8-hera; iOS `com.synexus.app` marketing version 1.5 build 3.
- Locked Hera companion hashes still match the previously recorded values for `companion.css` and `main.tsx`.
- Forward-only policy: `.cursor/rules/forward-only-development.mdc` and `docs/FORWARD_ONLY_DEVELOPMENT.md`
- Recovery helper: `scripts/certification/owner-recovery.mjs`. It refuses to run without `OWNER_RECOVERY_AUTHORIZED=yes`, preserves newer local user data, and does not overwrite the working system.

Remote branch protection was not changed because this work was not pushed.

## Existing capabilities retained

- Hera remains the executive intelligence. Alexis remains the trading commander.
- The existing Myrmidon legion, paper engine, security veto, risk engine, copy-trading controls, and audit persistence were not replaced.
- Hard capital ceiling remains 50%. Owner default exposure remains 10%.
- `ALEXIS_LIVE_EXECUTION_HARD_OFF` remains true.
- Existing artwork, voice files, and public SyNScan layout were not redesigned.

## Added on the isolated branch

- Independently permissioned Spotter, Researcher, Challenger, Risk Manager, and Order Operator roles. Discovery cannot approve, size, or execute. Challenger veto cannot be overridden. Signing and live submission are denied in code.
- Documented paper lifecycle: DETECTED, VERIFIED, CLEARED, RESERVED, AWAITING_SIGNATURE, SUBMITTED, CONFIRMED, RECONCILED, plus REJECTED, EXPIRED, UNKNOWN, and FROZEN.
- Append-only in-process intelligence journal with hash chaining. Simulated outcomes are stored separately from wallet outcomes.
- Emergency freeze for failed security checks, stale data, accounting conflicts, unavailable required APIs, daily loss, journal write failure, unauthorized policy changes, and outdated builds.
- Position inspection that prepares exit proposals and does not treat a stop as a guaranteed sale or guaranteed maximum loss.
- Central provider layer for presence, timestamps, caching, and independent-upstream counting.
- Hera oversight text appended to the existing Alexis briefing, using recorded journal and provider state.
- Owner page `/owner/intelligence`, linked from the owner integrations page. Unauthenticated API access returns 401. Without an owner grant, the page redirects to the public home.
- Additive migration `supabase/migrations/20261211_alexis_intelligence_journal.sql`. It was not applied to the production database.
- Forward-only gate added to the certified regression workflow.

## Provider check on this machine

Presence means configuration is present. It is not by itself a live response.

| Provider | Presence | Live check |
| --- | --- | --- |
| DexScreener | configured | HTTP 200 |
| Raydium | configured | HTTP 200 |
| RugCheck | configured | HTTP 200 |
| CoinGecko | configured | HTTP 200 |
| Jupiter | configured | HTTP 200 |
| Helius | configured | LIVE on the BONK cross-verify |
| Birdeye | configured | LIVE on the BONK cross-verify |
| Nansen | configured | LIVE on the BONK cross-verify |
| FluxRPC | configured | LIVE on the BONK cross-verify |
| Alchemy | configured | Presence only in this check |
| GoPlus | configured | Authenticated BONK security reading succeeded; allowed true; guarantee false |

BONK cross-verify agreement was `aligned`. Seven providers reported LIVE. Shared upstreams are counted once by the new confirmation helper.

## Measured tests

- Five-agent deterministic suite: 20 tests, 20 passed, 0 failed.
- Full regression gate: 316 tests, 316 passed, 0 failed, 71 suites.
- Forward-only gate: passed.
- TypeScript project build check (`tsc -b`): passed.
- Locked Hera companion hash check: matched.

The 20/20 result covers the defined permission, identity, honeypot, exit-liquidity, wash-volume, stale-data, conflict, duplicate, reservation, recipient, policy, journal, missing-data, accounting, freeze, lifecycle, position, and outdated-build cases. It is not a 99% trading-accuracy score and does not guarantee profitability.

The earlier isolated paper evaluation remains the trading-performance record: original annual series 11 trades and 45.45% win rate. That result was not rewritten.

## Incomplete relative to the full request

- Spotter does not yet run a continuous market monitor. It evaluates supplied evidence and deduplicates repeated signals.
- The journal is process-local until the owner approves applying the migration and enabling durable persistence.
- Database policies are written in the migration and are not active in production.
- Position protection is an inspection function. It is not a new live background executor.
- The owner dashboard was verified for access control. The signed-in owner view was not opened in this session.
- Order Operator simulates only. It does not sign, broadcast, or reconcile a live chain transaction, because live execution remains off.
- GitHub branch protection and production deployment validation were not changed remotely.

## Approval requested

Approval is required before any of the following:

- Production deployment
- Applying the additive database migration
- Pushing this branch
- Enabling live trading or changing live execution permissions
- Any destructive recovery

The current production system was left in place.
