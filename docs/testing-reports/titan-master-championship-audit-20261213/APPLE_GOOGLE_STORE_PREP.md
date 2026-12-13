# PRIORITY 5 — Apple TestFlight & Google Play prep

**Date:** 2026-12-13  
**Note:** Membership payment acknowledged; local machine still lacks signing identities.

## Apple (TestFlight)

| Item | Status |
| --- | --- |
| Paid Apple Developer membership | Owner states paid — **verify activation** in [developer.apple.com/account](https://developer.apple.com/account) (Agreements, Tax, Banking; Program status Active) |
| Team ID in Xcode project | `DEVELOPMENT_TEAM = ""` in `ios/SyNexusllc.xcodeproj/project.pbxproj` |
| Codesigning identities on this Mac | **0 valid identities** (`security find-identity -v -p codesigning`) |
| Bundle ID | `com.synexus.app` |
| Capacitor appId | `com.synexus.app` |
| Scheme | `SyNexusllc` (`xcodebuild -list` OK) |

### Configure DEVELOPMENT_TEAM (owner action)

1. Open Apple Developer → Membership → copy **Team ID** (10 characters).
2. In Xcode: open `ios/SyNexusllc.xcodeproj` → Signing & Capabilities → Team = your paid team (Automatic signing).
3. Or set in `project.pbxproj` both Debug/Release:
   `DEVELOPMENT_TEAM = YOURTEAMID;`
4. Create App Store Connect app record for `com.synexus.app` if missing.
5. Archive: Product → Archive → Distribute → App Store Connect → TestFlight.
6. Complete privacy nutrition labels, export compliance, age rating.

**Blockers until Team ID + certificate are on this Mac:** cannot produce a signed IPA/TestFlight build from this environment.

## Google Play (companion + main)

| Item | Status |
| --- | --- |
| Companion applicationId | `com.titanai.hera` |
| versionCode / versionName | **17 / 1.15-hera** |
| In-repo release signingConfig | **Missing** (`storeFile` not configured) |
| `.aab` artifact | **None** in workspace |
| Available artifacts | Debug APKs under `releases/` + OTA APK on `www.synexus.pro/hera-companion/` |

### Signed AAB prep (owner keystore required)

```bash
# After keystore is available (never commit keystore or passwords):
cd hera-android
./gradlew :app:bundleHeraRelease
# Output typically: app/build/outputs/bundle/heraRelease/*.aab
```

Play Console needs: app listing, content rating, Data safety, target API level, signed AAB.

### Play appeal

If the app was rejected/suspended previously, gather: rejection email reason codes, policy citations, and a written remediation (privacy policy URL, Data safety answers, restricted-permission justification). Appeal via Play Console → Help → Appeal. Exact requirements depend on the prior decision letter (not available in this audit).

## Compliant subscription options (both stores)

Permanent SyNexus rules: **do not restore Paddle / Stripe / RevenueCat / Square.**

Store-compliant paths that fit those rules:

| Platform | Compliant option | Notes |
| --- | --- | --- |
| iOS | **Apple In-App Purchase (StoreKit 2)** | Digital subscriptions must use IAP; external web checkout for digital goods is restricted. |
| Android | **Google Play Billing** | Digital subscriptions must use Play Billing for Play-distributed builds. |
| Web (existing) | Keep current SyNexus web membership (non-store) | Do not wire abandoned SDKs; web and store catalogs must not double-charge without careful entitlement design. |

**Recommendation:** Design store products that map to existing Pantheon / Next Level entitlements server-side, implement StoreKit 2 + Play Billing natively (or a future owner-approved billing adapter that is **not** the abandoned SDKs). No paid billing SDK was added in this remediation phase.
