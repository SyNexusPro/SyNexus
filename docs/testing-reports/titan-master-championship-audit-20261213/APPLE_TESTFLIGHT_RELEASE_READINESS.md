# SyNexus Apple TestFlight — Release Readiness Report

**Generated:** 2026-12-13  
**Primary objective:** Signed iOS build into App Store Connect / TestFlight  
**Google Play / AAB / Play appeals:** **DEFERRED** (Android + `com.titanai.hera` companion code preserved; not on the active checklist)

---

## Verdict

| Gate | Result |
| --- | --- |
| iOS unsigned compile (`SyNexusllc` Release, simulator, `CODE_SIGNING_ALLOWED=NO`) | **PASS — BUILD SUCCEEDED** |
| Signed Archive / TestFlight upload from this Mac | **BLOCKED** — 0 codesigning identities; `APPLE_DEVELOPMENT_TEAM` empty |
| PR #5 (mouth overlay + RLS + Alexis/Wire) | **OPEN, MERGEABLE, checks green, merge BLOCKED** — needs 1 approving review (branch protection; enforce_admins) |
| Vercel production (`www.synexus.pro`) | **READY** on `main` @ `a189e9e` (`dpl_JA6H2h1…`) — **does not yet include PR #5** |
| Live trading | **HARD-OFF** (`ALEXIS_LIVE_EXECUTION_HARD_OFF === true`) |
| HiveMind | **Decommissioned** (preserve tests pass; prod project is `synexus`) |

**TestFlight is not upload-ready until you (1) approve+merge PR #5, (2) confirm prod deploys that commit, (3) set Team ID + Apple ID signing on this Mac, (4) Archive → Distribute.**

---

## Actual test results (this session)

| Check | Command / evidence | Result |
| --- | --- | --- |
| iOS Release compile | `xcodebuild -project ios/SyNexusllc.xcodeproj -scheme SyNexusllc -configuration Release -sdk iphonesimulator CODE_SIGNING_ALLOWED=NO` | **BUILD SUCCEEDED** |
| Codesigning identities | `security find-identity -v -p codesigning` | **0 valid identities** |
| Mouth overlay removed | `node --import tsx --test tests/hera-voice/standaloneRegression.test.ts` | **5/5 pass** |
| Marin / wake / companion floor | `node --import tsx --test tests/hera-voice/companionRestoreGuards.test.ts` | **5/5 pass** |
| Companion hash lock | `node scripts/verify-hera-companion-protected.mjs` | **OK (18 hashes)** |
| Live trading hard-off | `node --import tsx --test lib/server/alexis/liveLockdown.test.ts` | **4/4 pass** |
| HiveMind / Wire / branding preserve | `node --import tsx --test lib/server/community/preserve.test.ts` | **7/7 pass** |
| PR #5 CI | GitHub Actions `regression` on PR #5 | **SUCCESS** |
| PR #5 Vercel preview | Check rollup | **SUCCESS** |
| Prod home | `https://www.synexus.pro/` | **HTTP 200** |
| Jupiter lite quote | `lite-api.jup.ag/swap/v1/quote` (1 SOL→USDC sample) | **HTTP 200**, `outAmount` present |
| Legacy Jupiter v6 host | `quote-api.jup.ag` | **DNS fail / dead** — product already on lite-api |
| RugCheck sample | `api.rugcheck.xyz` BONK summary | **HTTP 400** fail-soft (do not invent scores) |
| Hera Android companion | `hera-android` present | **Preserved** `com.titanai.hera` vc17 / 1.15-hera |

---

## iOS project configuration (verified)

| Item | Value |
| --- | --- |
| Primary Xcode project | `ios/SyNexusllc.xcodeproj` (scheme `SyNexusllc`) |
| Capacitor project | `ios/App` (same bundle id; Team via xcconfig) |
| Bundle ID | `com.synexus.app` |
| Display name | SyNexus |
| Marketing version / build | **1.5 / 3** |
| Deployment target | iOS **16.0** |
| Signing style | Automatic |
| Team wiring | `DEVELOPMENT_TEAM = $(APPLE_DEVELOPMENT_TEAM)` via `ios/SyNexusllc/{Debug,Release}.xcconfig` → `#include? ../App/Team.xcconfig` |
| Local Team file | `ios/App/Team.xcconfig` (**gitignored**) — copy from `Team.xcconfig.example` |
| Privacy strings | Mic, Speech, Face ID, Camera, Photo Library present; `ITSAppUsesNonExemptEncryption = false` |
| Deep link | `synexus://` |
| Wallet query schemes | phantom, solflare, backpack, wc |

---

## API providers (free-tier / fallback stance)

| Provider | Status | Stance for Apple release |
| --- | --- | --- |
| Jupiter | Lite API **healthy** | Keep `lite-api.jup.ag`; do not depend on dead `quote-api.jup.ag` |
| Helius | Quota / key sensitive | Server-only key; Flux/public RPC fallbacks already in client paths — no new paid plan |
| RugCheck | Sample 400 | Fail-soft; never fabricate security scores |
| Nansen | Optional / probe paths fragile | Skip when not configured; do not add paid upgrade |

No paid SDKs or billing restorations (Paddle/Stripe/RevenueCat/Square remain out).

---

## PR #5 + production deploy

| Item | Detail |
| --- | --- |
| PR | https://github.com/SyNexusPro/SyNexus/pull/5 |
| Head | `05bb451` — RLS, Hera mouth overlay removal, Alexis paper + Wire |
| Checks | `regression` SUCCESS; Vercel preview SUCCESS |
| Merge state | **BLOCKED** — requires **1 approving review**; `enforce_admins: true` |
| Collaborators visible to API | Only `SyNexusPro` — **self-approve is not available** |
| Current prod | `main` @ `a189e9e` → deployment `dpl_JA6H2h1D5hnm6mpL6L2SGQ61rkXm` |
| After merge | Vercel must deploy the **merge commit** on `main` to `www.synexus.pro` before shipping a Capacitor shell that loads production |

Do **not** force-merge or disable branch protection. Do **not** redeploy older baseline SHAs (`430170b`, `ca48d2b`, locked baseline tag tip).

---

## Owner actions to finish TestFlight (exact order)

### A. Merge PR #5 (owner / second reviewer)

1. Open https://github.com/SyNexusPro/SyNexus/pull/5  
2. Have a **second GitHub user with write access** click **Approve** (branch protection requires 1 review; admins cannot self-bypass).  
   - If you are the only human account: add a trusted collaborator temporarily, or approve from a second owner account you control.  
3. Click **Merge pull request** (merge commit preferred).  
4. Wait for Vercel production: confirm inspector shows `githubCommitRef=main` and SHA = the merge commit (not `a189e9e`).  
5. Spot-check `https://www.synexus.pro/` — Hera face without mouth circle; auth still works.

### B. Apple Developer + signing on this Mac

1. Confirm [developer.apple.com/account](https://developer.apple.com/account) Program status **Active** (Agreements / Tax / Banking complete).  
2. Copy **Team ID** (10 characters) from Membership.  
3. Xcode → Settings → Accounts → sign in with the Apple ID on the paid team → Download Manual Profiles if prompted.  
4. Create local team file:
   ```bash
   cp ios/App/Team.xcconfig.example ios/App/Team.xcconfig
   # Edit: APPLE_DEVELOPMENT_TEAM = YOURTEAMID
   ```
5. Open `ios/SyNexusllc.xcodeproj` → Signing & Capabilities → Team = your paid team; Bundle ID `com.synexus.app`.  
6. Confirm `security find-identity -v -p codesigning` shows at least one **Apple Development** / **Apple Distribution** identity.

### C. App Store Connect

1. Create (or open) the app record for **SyNexus** / bundle `com.synexus.app`.  
2. Complete Privacy Nutrition Labels (mic, speech, Face ID, camera/photos as used; account data as applicable).  
3. Export compliance: encryption only standard HTTPS → matches `ITSAppUsesNonExemptEncryption = false`.  
4. Age rating / crypto disclosure: informational trading / paper Alexis; **no live trading**; no custody claims beyond wallet connect.  
5. Subscriptions: digital IAP must use **StoreKit** if sold inside the iOS binary; do **not** restore abandoned payment SDKs. Web membership stays on web until StoreKit is owner-authorized.

### D. Archive and TestFlight

1. Xcode: scheme `SyNexusllc`, destination **Any iOS Device (arm64)**, Product → **Archive**.  
2. Organizer → Distribute App → App Store Connect → Upload.  
3. App Store Connect → TestFlight → wait for processing → add internal testers → install on device.  
4. Device smoke: sign-in + 2FA, mic permission, Hera barge-in, wallet connect, SyNScan, Wire, social, subscription entitlements, Alexis **paper only**.

---

## Deferred (not deleted)

- Google Play submission, Play Console appeals, release keystore / AAB generation  
- Standalone Hera Android companion remains at `hera-android/` (`com.titanai.hera`)

---

## Checkpoint

Tag recommendation after this prep lands on the feature branch:

`checkpoint/apple-testflight-prep-20261213`

Baseline remains **`SYNEXUS-LOCKED-BASELINE-V1`** / `baseline/SYNEXUS-LOCKED-V1`. Forward-only; no force-push to `main` or baseline refs.
