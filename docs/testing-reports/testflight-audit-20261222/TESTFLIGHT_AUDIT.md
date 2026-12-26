# SyNexus TestFlight Audit

**Date:** 2026-12-22  
**Tip audited:** `feat/titan-master-execution` @ `0c9275a`  
**Production host (Capacitor):** `https://www.synexus.pro`  
**Live trading:** `ALEXIS_LIVE_EXECUTION_HARD_OFF = true` (compile-time; must stay)

---

## Verdict

| Gate | Status | Evidence |
| --- | --- | --- |
| iOS shell identity | **PASS** | `com.synexus.app` · marketing **1.5** · build **3** · iOS 16+ |
| Capacitor loads Production | **PASS** | `server.url = https://www.synexus.pro` · site HTTP 200 · Wire API live |
| Signing identities on Mac | **PASS** | Apple Development + **Apple Distribution: SYNEXUS LLC (TYTQVK9B48)** |
| App ID + Store profile | **PASS** | Local Store profile `TYTQVK9B48.com.synexus.app` (Xcode-managed) |
| Team.xcconfig | **PASS (local)** | `APPLE_DEVELOPMENT_TEAM = TYTQVK9B48` (gitignored) |
| **Archive / TestFlight upload** | **FAIL — BLOCKED** | No registered team devices → Automatic cannot mint Development profile; archive failed |
| Release sync (branch → Production) | **OPEN** | Branch is **54 commits ahead** of `origin/main` (`df4e3d1`); TF shell still serves Production |
| Stripe web membership | **PASS** | Prior live verify 2026-12-22; iOS correctly refuses Stripe (`ios_requires_apple_iap`) |
| Apple IAP purchases | **NOT ARMED** | Scaffold only: `APPLE_IAP_ENABLED` false; no shared/webhook secrets locally |
| Alexis paper hard-off | **PASS** | `hardOff true` · `liveExecutionPermitted false` |
| Hera companion locks | **PASS** | `verify-hera-companion-protected.mjs` **18/18** |
| Physical iPhone E2E | **UNTESTED** | Needs signed install |

**TestFlight readiness:** software + Distribution cert + App ID are in place. **Upload is blocked** until a device is registered (or Automatic signing succeeds in Xcode) **and** owner approves archive/upload. Testers will see **Production** content until merge/deploy of this tip.

---

## What works now

- Capacitor iOS app `ios/App` → bundle `com.synexus.app`, Face ID / mic / secure storage usage strings present
- Production shell reachable; Wire news feed responding
- Stripe web billing verified earlier today; iOS path forced to Apple IAP policy
- Alexis paper-only legion + five-agent pipeline; live execution hard-off
- Hera Marin lock hashes current after owner-approved refresh
- Platform canon honest: web Stripe + iOS Apple IAP

---

## Archive failure (reproduced this audit)

```text
Your team has no devices from which to generate a provisioning profile.
No profiles for 'com.synexus.app' were found (iOS App Development).
** ARCHIVE FAILED **
```

Store distribution profile **exists**, but Automatic archive still needs a Development profile path (device UDID on the team). Manual override of the Xcode-managed Store profile also failed against Capacitor SPM targets.

---

## Owner checklist (ordered)

### P0 — Unblocks TestFlight upload

1. **Apple Developer → Devices** — register at least one iPhone UDID for team `TYTQVK9B48`
2. In Xcode: open `ios/App/App.xcodeproj` → scheme **App** → **Any iOS Device** → **Product → Archive** (Automatic signing + Team `TYTQVK9B48`)
3. Organizer → **Distribute App → App Store Connect → Upload** (explicit owner approval)
4. App Store Connect: confirm app record, Agreements / Tax / Banking, create TF group + invite testers

### P0 — Content testers will actually see

5. **Merge / deploy** `0c9275a` (or approved tip) to Production so Capacitor’s `www.synexus.pro` matches this branch  
   - Without this, TF installs an older Production shell even if the local archive is new

### P1 — Before promising paid unlocks on iPhone

6. Create App Store Connect subscription products matching `next_level_monthly` / `pantheon_monthly` (and annual IDs if used)
7. Add In-App Purchase capability in Xcode once products exist
8. Set `APPLE_IAP_ENABLED` + `VITE_APPLE_IAP_ENABLED` + shared/webhook secrets **only after** products + owner approve  
   - Until then: TF can still ship; Pricing shows IAP-not-armed; complimentary/restored entitlements still apply

### P1 — Device smoke after install

9. Mic / Marin / barge-in / background mic stop  
10. Face ID + secure storage  
11. Sign-in + Turnstile  
12. Pantheon gate for Alexis (paper honesty — no live profit claims)

### P2 — Not TF blockers

13. Production env typo cleanup (`STIPE_*`, `GPLUS_*`, `VITE_SOLONA_*` if still present)  
14. Hera Android companion www rebundle / release signing (separate from iOS TF)  
15. Alexis measured 72%/25% edge — paper only; do not market as proven

---

## Do not change for this ship

- Logo / brand / SynScan home / bottom nav  
- Hera Marin + face artwork  
- Live trading hard-off  
- No Paddle / RevenueCat / Square restore  
- No second chatbot framework  

---

## Suggested go / no-go

| Question | Answer |
| --- | --- |
| Can we upload to TestFlight **today** without more Apple portal work? | **No** — register a device, then Archive from Xcode |
| Is the binary shell otherwise configured? | **Yes** — bundle ID, team, Distribution cert, Store profile, Capacitor URL |
| Should paid IAP be required for first TF build? | **No** — ship scaffolded; arm IAP in a follow-up after products |
| Must Production be synced before inviting testers? | **Strongly yes** if you want them on tip `0c9275a` features |
