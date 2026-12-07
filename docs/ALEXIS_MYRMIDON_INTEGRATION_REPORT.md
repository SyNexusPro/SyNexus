# Alexis × SyNexus integration report (Myrmidon / Pantheon)

**Branch:** `feature/alexis-titan-myrmidon-integration`  
**Backup:** `Documents/SyNexus-Complete-Backup/backups/pre-alexis-myrmidon-20261206-204954`  
**USB:** `/Volumes/NO NAME/The Alexus Project` — **not modified**

## What was preserved

- Entire Alexus engine at `~/Alexus` / `vendor/alexus-engine` (100 corps specialists, capital 50% hard ceiling, learning stores, journals, pause/kill switches)
- All prior SyNexus features: Hera, SyNScan, Academy, community, wallets, auth, membership pricing/trials, charts, mobile projects
- Existing Alexis Trading Center + Titan Trading Gateway modules (extended, not replaced)
- No credentials committed; `.env` excluded from backups; `vendor/alexus-engine` remains gitignored

## What was added (additive)

| Area | Location |
|---|---|
| Feature flag (default **off**) | `ALEXIS_PANTHEON_ENABLED` — `lib/server/alexis/featureFlag.ts` |
| Myrmidon Legion mapping (100 existing agents) | `lib/server/alexis/myrmidon/inventory.ts` |
| Central orchestration + dedupe | `lib/server/alexis/myrmidon/orchestrator.ts` |
| Deterministic customer risk engine (50% hard cap) | `lib/server/alexis/riskEngine.ts` |
| Frontend-independent worker contracts | `lib/server/alexis/workers/runtime.ts` |
| Setup UX (7 steps) | `/alexis/setup` — `src/pages/AlexisSetup.tsx` |
| Legion / workers APIs | `/api/alexis/legion`, `/api/alexis/workers` |
| Phantom adapter + platform research notes | `tradingGateway/adapters/phantom.ts`, `platformResearch.ts` |
| Additive DB migration | `supabase/migrations/20261207_alexis_pantheon_additive.sql` |

### Myrmidon mapping (existing corps → legion)

| Legion division | Existing corps |
|---|---|
| Recon | Discovery (D01), Tape (D02) |
| Sentinel | Security (D04), Liquidity (D05) |
| Vanguard | Execution (D06) |
| Oracle | Quality (D03) |
| Aegis | Capital (D07) |
| Spartan | Exits (D08) |
| Hermes | Command (D10) |
| Athena | Audit (D09) |

Agents were **mapped**, not rewritten. Specialists cannot independently submit orders.

## Membership

- Alexis + gateway included with Pantheon **$20/mo** — no separate bot price change
- Backend gate: Pantheon tier or owner; members also need `ALEXIS_PANTHEON_ENABLED=true`
- Owner admin access preserved (feature flag bypass for owner scope)

## Live trading status (honest)

**Not enabled for customers.**  
Do **not** treat simulation, quotes, or scaffolded workers as completed live exchange integrations.

Live requires all of: official platform support, commercial permission, partner approvals, jurisdiction eligibility, explicit customer auth, `ALEXIS_LIVE_TRADING_ENABLED`, `TITAN_GATEWAY_LIVE_ENABLED`, owner arming, and owner testing sign-off.

## Tested

- TypeScript project build (`tsc -b`)
- Production `npm run build`
- Unit tests: risk ceiling, fee skip, 100-agent map, duplicate-order prevention
- Hera approved-tools suite (prior gateway_status tool)

## Incomplete / owner follow-ups

1. Flip `ALEXIS_PANTHEON_ENABLED` only after owner QA
2. Apply Supabase migration in the target environment
3. Wire durable job queue (Redis/etc.) beyond process-local scaffold
4. Complete Coinbase OAuth + Kraken policy review before any CEX live claims
5. Legal/platform commercial-use review
6. Full web / Android / iOS regression pass on device builds
7. Persist customer settings to `alexis_customer_settings` (table ready; runtime still process-local)
8. Do not enable customer live trading until the above are done

## Potential conflicts watched

- Membership prices/trials: **unchanged**
- Hera order rights: **still none**
- Alexus USB + engine intelligence: **untouched**
- Frontend open-tab trading: workers designed to be independent (not live-armed)
