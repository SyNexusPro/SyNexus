# Store prep — Apple primary / Google Play deferred

**Date:** 2026-12-13  
**Directive:** Apple iOS + TestFlight are the primary release objectives. Google Play submission, Android release signing, AAB generation, and Play appeals are **removed from the active checklist** until further notice.

**Canonical readiness report:** [APPLE_TESTFLIGHT_RELEASE_READINESS.md](./APPLE_TESTFLIGHT_RELEASE_READINESS.md)

## Apple (active)

| Item | Status |
| --- | --- |
| Paid Apple Developer membership | Owner states paid — verify Active in developer.apple.com |
| Team ID wiring | `DEVELOPMENT_TEAM = $(APPLE_DEVELOPMENT_TEAM)` via `ios/SyNexusllc/*.xcconfig` → `ios/App/Team.xcconfig` (gitignored) |
| Codesigning on this Mac | **0 identities** until Xcode Apple ID + Team ID |
| Bundle ID | `com.synexus.app` |
| Unsigned Release compile | **BUILD SUCCEEDED** |
| Signed Archive / TestFlight | **Blocked on owner Team ID + certificates** |

## Google Play (deferred — code preserved)

| Item | Status |
| --- | --- |
| Companion `com.titanai.hera` | **Preserved** — do not delete |
| versionCode / versionName | 17 / 1.15-hera |
| Release signing / AAB / Play appeal | **Deferred** — not on active checklist |

## Subscriptions

Do not restore Paddle / Stripe / RevenueCat / Square. iOS digital goods require StoreKit when sold in-app; web membership remains separate until owner authorizes StoreKit work.
