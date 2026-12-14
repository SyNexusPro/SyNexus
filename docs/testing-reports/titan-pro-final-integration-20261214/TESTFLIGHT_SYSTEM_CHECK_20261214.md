# SyNexus — Pre-TestFlight system check

**Checked:** 2026-12-14 (local tip `1534fad` on `feat/titan-master-execution`)  
**Verdict:** **NOT READY to upload** — product static gates pass; merge + Apple signing + prod SHA still block.

Shell loads `https://www.synexus.pro` (Capacitor remote). Do not Archive until that host serves the merge SHA you intend to ship.

---

## Must-fix before TestFlight (blockers)

| # | Item | Status | Owner action |
| --- | --- | --- | --- |
| 1 | **PR #5 merge** | **BLOCKED** — checks green, auto-merge armed, `reviewDecision=REVIEW_REQUIRED` (self-approve does not count) | Second write-access GitHub account **Approve** → merge |
| 2 | **Production = merge SHA** | Prod still on `main` @ `a189e9e` (HiveMind decommission). Feature tip `1534fad` (Arkham + Titan work) is **not** on prod | After merge, confirm Vercel Production deployment for the merge commit; spot-check `https://www.synexus.pro` |
| 3 | **Apple codesigning identities** | **0 valid identities** on this Mac | Xcode → Accounts → Apple ID on paid team → Download certificates; `security find-identity -v -p codesigning` must show ≥1 |
| 4 | **Signed Archive / ASC upload** | Not run (blocked by #3) | Xcode Organizer Archive → Distribute → App Store Connect / TestFlight |
| 5 | **Uncommitted product diffs** | Dirty: `heraPrompt.ts`, `realtime-session.ts`, `HeraRealtimeController.ts`, `gateway.ts`, companion hash JSON | Decide: commit into PR #5 **or** discard before shipping so TF shell does not diverge from reviewed tip |

---

## Pass (no code fix required for TestFlight static readiness)

| Check | Result |
| --- | --- |
| iOS unsigned Release compile (`SyNexusllc`, simulator, `CODE_SIGNING_ALLOWED=NO`) | **BUILD SUCCEEDED** |
| Bundle ID | `com.synexus.app` |
| Marketing / build | **1.5 / 3** |
| `APPLE_DEVELOPMENT_TEAM` in `ios/App/Team.xcconfig` | Present (10-char Team ID) |
| Privacy strings (mic, speech, Face ID, camera) + encryption flag | Present |
| `PrivacyInfo.xcprivacy` + App Icon | Present |
| Account deletion page + `/api/account/delete` | Present |
| Capacitor remote URL | `https://www.synexus.pro` |
| Live trading hard-off | `ALEXIS_LIVE_EXECUTION_HARD_OFF === true` (4/4 tests) |
| Client trading default | Off unless `VITE_TRADING_ENABLED=true` (not set in Production env list) |
| Hera companion restore guards | 5/5 pass |
| Companion protected hashes | OK (18) |
| Mouth overlay / face regression | 5/5 pass |
| Community / HiveMind preserve | 7/7 pass |
| Arkham unit + voice lookup | 6/6 pass |
| PR #5 CI | `regression` SUCCESS · Vercel preview SUCCESS |
| Prod HTTP | `www.synexus.pro` → 200 |
| Production keys present (names only) | OPENAI, HELIUS, NANSEN, GOPLUS_API_KEY, COINALYZE, SANTIMENT, PYTH, ARKHAM, Supabase, SYNEXUS_TITAN, HERA_INGEST, WalletConnect |
| `alexis_job_queue` RLS | Previously remediates applied (prior evidence); not re-probed this pass |

---

## Soft / non-blocking for first TestFlight (track, do not invent)

| Item | Note |
| --- | --- |
| Alexis paper 1000 shortfall | Prior evidence incomplete daily/intraday sims — paper only; not a store blocker |
| Device E2E | Wake / barge-in / mic on physical device still UNTESTED |
| App Store Connect | Privacy Nutrition Labels, content rating, agreements — owner portal |
| Google Play / Hera companion AAB | Deferred; companion preserved, not on Apple checklist |
| `GOPLUS_API_SECRET` | Confirm still present alongside `GOPLUS_API_KEY` before relying on signed SyNScan in prod smoke |
| Helius quota | Fail-soft / fallbacks; do not buy plans without approval |
| Live Arkham probe | Key present in Production; live HTTP not pulled this pass (no secret export) |

---

## Exact order to ship TestFlight

1. Second reviewer **Approve** [PR #5](https://github.com/SyNexusPro/SyNexus/pull/5) → auto-merge lands on `main`.  
2. Resolve uncommitted Hera prompt/controller diffs (commit or revert).  
3. Confirm Vercel Production SHA = merge commit; open `https://www.synexus.pro` signed-in smoke (Hera voice, account deletion link, trading UI still off).  
4. Install Apple signing identity on this Mac (Team ID already in `Team.xcconfig`).  
5. Archive `ios/SyNexusllc.xcodeproj` / Capacitor `ios/App` as you normally ship → upload to App Store Connect → internal TestFlight.

**Do not** force-merge, disable branch protection, or ship an older APK/IPA over a newer approved build.
