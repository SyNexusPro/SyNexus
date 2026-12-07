# PROJECT OLYMPUS — Phase 1 Report (Apple readiness & security)

Date: 2026-12-07  
Repo: `/Users/chrisdebates/SyNexus` @ `feature/alexis-titan-myrmidon-integration`  
Checkpoint: `backups/pre-olympus-phase1-20261207-042734` + git tag `checkpoint/pre-olympus-phase1-20261207-042734`  
USB / Complete-Backup/project: **untouched**

## Review-set reconciliation

| Count | Source |
| --- | --- |
| **52** | Files in commit `6437d55` (Alexis / Myrmidon / Gateway integration) — preserved |
| **+7 Phase 1 tracked additions (this phase)** | Privacy manifest, entitlements/xcconfigs, account deletion, Apple IAP architecture, docs/migration — see git status |
| **59** | Likely Cursor “files for review” view mixing the 52-file commit with additional open/changed Phase 1 files; no prior work was deleted |

All legitimate Alexis/Myrmidon/Gateway development remains intact.

## Completed improvements (evidence)

1. **Privacy Manifest** — `ios/App/App/PrivacyInfo.xcprivacy` added and referenced in `project.pbxproj`.
2. **Xcode signing prep** — `App.entitlements`, `Team.xcconfig` / example, `Release.xcconfig`, `DEVELOPMENT_TEAM = "$(APPLE_DEVELOPMENT_TEAM)"` on Debug/Release. **Team ID intentionally empty pending owner authorization.**
3. **TestFlight script gates** — `scripts/ios-testflight.mjs` now requires Privacy Manifest + non-empty Team ID before archive.
4. **npm critical path** — `package.json` `overrides.cross-spawn = 7.1.1` (nested patch; no forced major upgrades of direct deps).
5. **Secure in-app account deletion** — `POST /api/account/delete` + `lib/server/account/deletion.ts` + UI confirms with `DELETE`; mailto remains fallback when signed out / API unavailable.
6. **Apple subscription architecture** — `lib/server/membership/appleIap.ts`, webhook ingress `api/_routes/membership/apple-webhook.ts`, client policy `src/lib/iosSubscription.ts`. Maps into existing membership ledger. **Live IAP not armed** (`APPLE_IAP_ENABLED` / `VITE_APPLE_IAP_ENABLED` default off).
7. **SECURITY.md** — replaced GitHub template with SyNexus reporting channel.
8. **Official Apple requirements review** — see § below.

## Dependency vulnerability investigation

Full tree before override: 3 critical / 28 high / 11 moderate.  
Production omit-dev before override: **1 critical** (`cross-spawn` via `@capacitor/cli`) / 23 high / 9 moderate.  
**After nested `cross-spawn@7.1.1` override (no forced direct major upgrades):** full tree **0 critical** / 29 high / 11 moderate; production **0 critical** / 23 high / 9 moderate. Wallet packages still resolve (`@reown/appkit`, adapter, `@walletconnect/solana-adapter`).

| Bucket | Action |
| --- | --- |
| Critical `cross-spawn` | Nested override → **7.1.1** (Windows command injection GHSA fixes) |
| Critical promptfoo / `@opencode-ai/sdk` | Dev-only eval chain; cleared via same `cross-spawn` override; **promptfoo major not forced** |
| High `@reown/appkit*` / walletconnect / zod / viem / x402 | **Residual** — npm’s suggested “fix” downgrades `@walletconnect/solana-adapter` to 0.0.6 (major / unsafe for connectivity). No forced upgrade/downgrade applied. |
| High `bigint-buffer` | **Residual** — no upstream fix; Solana buffer-layout transitive |
| High `tar` (`@capacitor/cli`) | Documented; avoid forcing Capacitor major in Phase 1 |
| Dev `mongoose` / `engine.io` via promptfoo | Dev-only residual |

Wallet connectivity intentionally preserved.

## Remote WebView vs Guideline 4.2 / 4.7

Current default: Capacitor `server.url = https://www.synexus.pro` (`capacitor.config.ts`).

**Risk:** App Review may treat a remote-only shell as insufficient “app-like” functionality (4.2) and “software not embedded in the binary” (4.7).

**Native value already present:** Face ID / biometrics plugin, wake-word + mic/speech strings, secure storage, wallet URL schemes, Hera voice stack, non-custodial AppKit.

**Recommendation for archive/TestFlight (not auto-deployed):** build with `CAPACITOR_USE_LOCAL=1` so UI ships in `dist/`, keep API calls to production. Owner approval required before changing the default production remote URL strategy.

## Apple requirements verified (Nov 2025 guidelines + Privacy Manifest docs)

- **3.1.1 / 3.1.2** — Digital unlocks/subscriptions on iOS → IAP; architecture prepared, not live.
- **3.1.5** — Crypto wallets OK for org developers; exchanges need licensing where offered; mining on-device forbidden.
- **4.2** — Must exceed repackaged website (local bundle + native features).
- **5.1.1(v)** — Account deletion in-app (implemented for signed-in users).
- **5.1.1(ix) / 5.1.2(i)** — Crypto exchanges called out as highly regulated; disclose third-party AI data sharing + consent (Hera privacy/consent work continues in Phase 2).
- **Privacy Manifest** — Required Reason APIs declared (UserDefaults, FileTimestamp, SystemBootTime, DiskSpace).

## Unresolved blockers (owner action required)

1. **Apple Developer Team ID** — provide authorization / Team ID for `ios/App/Team.xcconfig`.
2. **Signing identities on this Mac** — currently **0** (`security find-identity`). Sign into Xcode → Accounts → download certs.
3. **App Store Connect** — create app record, IAP products (`pantheon_monthly`, `next_level_monthly`, …), Paid Apps Agreement.
4. **Arm IAP** — only after products exist: set `APPLE_IAP_ENABLED=true`, `VITE_APPLE_IAP_ENABLED=true`, webhook secrets (no production deploy without approval).
5. **Reown/Solana residual highs** — needs upstream-safe patch path without breaking wallets.
6. **Production DB migration apply** — `20261207_account_deletion_requests.sql` not applied to production (local file only; no prod DB changes without approval).
7. **Archive/TestFlight upload** — blocked until Team + certs; not attempted.

## Tests run

- `npm run test:account-delete` → 3/3 pass
- `npm run test:apple-iap` → 3/3 pass
- `lib/server/membership/policy.test.ts` → 7/7 pass
- Wallet package resolve smoke → pass
- Archive/TestFlight upload → **not run** (Team ID + signing identities missing)
