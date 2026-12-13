# PROJECT OLYMPUS — Master Remediation Checklist

Updated: 2026-12-07 · Repo: `/Users/chrisdebates/SyNexus`  
Apple Team ID / signing / App Store Connect: **BLOCKED (external)** — work continues elsewhere.

## Review-set reconciliation (~73 files)

- Commit `6437d55`: **52** Alexis/Myrmidon/Gateway paths — preserved
- Phase 1 local changes: privacy, signing, deletion, IAP architecture, SECURITY.md, docs (~20+)
- Cursor “73 files” ≈ 52 + Phase 1 + Phase 2+ in-progress paths; **no legitimate work deleted**

## Production dependency findings (omit-dev)

### Critical
| Package | Status |
|---|---|
| cross-spawn | **FIXED** via nested override `7.1.1` |

### High (19 remaining after nested patches; was 23) — individual triage
| # | Package | Root cause | Safe action | Status |
|---|---|---|---|---|
| 1 | bigint-buffer | Buffer overflow GHSA-3gc7-fjrx-p6mg | No upstream fix; Solana transitive | **OPEN — residual** |
| 2 | @solana/buffer-layout-utils | via bigint-buffer | Wait Solana upstream | **OPEN — residual** |
| 3 | @solana/spl-token | via buffer-layout / web3 | No forced upgrade | **OPEN — residual** |
| 4 | @reown/appkit | transitive wallet/pay/ui | npm suggests WC downgrade — **unsafe** | **OPEN — mitigate** (keep current; monitor Reown) |
| 5 | @reown/appkit-adapter-solana | via appkit + spl-token | Keep for connectivity | **OPEN — residual** |
| 6 | @reown/appkit-controllers | via wallet | Same | **OPEN — residual** |
| 7 | @reown/appkit-pay | via controllers/ui | Same | **OPEN — residual** |
| 8 | @reown/appkit-scaffold-ui | via controllers | Same | **OPEN — residual** |
| 9 | @reown/appkit-ui | via controllers | Same | **OPEN — residual** |
| 10 | @reown/appkit-utils | via x402/zod | Same | **OPEN — residual** |
| 11 | @reown/appkit-wallet | via zod | Same | **OPEN — residual** |
| 12 | @walletconnect/solana-adapter | pulls appkit 1.8 | Do **not** downgrade to 0.0.6 | **OPEN — residual** |
| 13 | @x402/core | via zod | Reown transitive | **OPEN — residual** |
| 14 | @x402/evm | via core/zod | Same | **OPEN — residual** |
| 15 | @x402/extensions | via core/zod | Same | **OPEN — residual** |
| 16 | @x402/svm | via core | Same | **OPEN — residual** |
| 17 | zod | memory exhaustion on oversized collections | Mitigate: never pass unbounded client JSON to zod from Reown path; no forced zod@4 | **OPEN — mitigated** |
| 18 | abitype | via zod | Same | **OPEN — residual** |
| 19 | @coinbase/cdp-sdk | via abitype/zod | Reown pay path | **OPEN — residual** |
| 20 | viem | via ws | Nested `ws@8.23.1` override | **CLEARED from high via ws patch** |
| 21 | ws | unbounded pong DoS | Override `8.23.1` | **CLEARED from high** |
| 22 | tar | Capacitor CLI unpack issues | Override `8.0.2` | **CLEARED from high** |
| 23 | minimatch | ReDoS / wildcard | Override `10.2.6` | **Reduced; may still appear moderate via rimraf** |

### Moderate (9)
| # | Package | Action | Status |
|---|---|---|---|
| 1 | fast-xml-parser | Override `5.12.1` | **PATCHED nested** |
| 2 | glob | Nested bump within v14 if available | **ATTEMPTED** |
| 3 | @solana/web3.js | via jayson | No forced major | **OPEN — residual** |
| 4 | jayson | via stream-json/uuid | Solana RPC | **OPEN — residual** |
| 5 | stream-json | O(depth²) DoS | Solana transitive | **OPEN — residual** |
| 6 | uuid | buffer bounds | Solana transitive | **OPEN — residual** |
| 7 | @solana/wallet-adapter-base | via web3 | Keep | **OPEN — residual** |
| 8 | @solana/spl-token-group | via web3 | Keep | **OPEN — residual** |
| 9 | @solana/spl-token-metadata | via web3 | Keep | **OPEN — residual** |

## Apple / external blockers (do not halt other work)
- [ ] Apple Developer Team ID in `ios/App/Team.xcconfig`
- [ ] Codesigning identities on build Mac
- [ ] App Store Connect app + IAP products
- [ ] Arm `APPLE_IAP_ENABLED` only after products exist
- [ ] Production apply of account_deletion migration (owner approval)

## Feature remediation (from original audits)
- [x] Phase 1 Privacy Manifest / deletion / IAP architecture / SECURITY.md
- [x] Genuine research specialists (Phase 2) — DexScreener+GoPlus+freshness labels
- [x] Real Sentinel backends (Phase 2b) — sentinelMonitor + Pulse overlay
- [x] Alexis durable persistence + workers (Phase 3) — hydrate/save + job queue (live still off)
- [x] Myrmidon measurable health / Oracle idle investigation — health.ts notes
- [x] Aegis simulated-balance tests (no real funds) — capitalSim.test.ts
- [x] Trading Gateway modular improvements (live still off) — status/docs preserved; live gated
- [x] Advanced AI / MCP / observability / wake — sentinel_status tool, researchEval, KG, wake restart
- [x] Regression + final re-audit — see CONTINUOUS_REMEDIATION_REPORT.md
- [x] **Phase 3 depth (2026-12-07):** Olympus hard live lockdown; Alexis intelligence briefing; 100 specialist KPIs; A2A; paper engine; sandbox catalog honesty; Pantheon sim UX — see `PHASE3_ALEXIS_MYRMIDON_REPORT.md` (28/28 tests)
- [x] **Phase 4 (2026-12-07):** Model router, agent memory, controlled learning, observability — see `PHASE4_FUTURISTIC_AI_REPORT.md`
- [x] **Re-audit code remediations (2026-12-07):** gateway Phase 3/4 routes; History→recallMemory; voice gateway/sentinel tools; liveEnabled honesty; Alexis paper flag default on; Android UV bg; showMe test — see `SYSTEM_REAUDIT_REPORT.md`

## Phase 3/4 live trading (mandatory)
- [x] Hard-off so env flags cannot arm live fills / workers on restart or deploy
- [x] Paper/simulation only for all Alexis + Myrmidon paths
- [ ] Owner-authorized future live phase (NOT started — requires explicit approval)
