# Apple development & distribution readiness

**Date:** 2026-12-16 (re-verified this pass)  
**Bundle ID:** `com.synexus.app`  
**Team:** SYNEXUS LLC `TYTQVK9B48`  
**Submit / Upload:** **NOT performed** (awaits explicit owner approval)

---

## Measured this Mac

| Check | Result | Evidence |
| --- | --- | --- |
| `APPLE_DEVELOPMENT_TEAM` in `ios/App/Team.xcconfig` | **PRESENT** (gitignored) | Resolved `DEVELOPMENT_TEAM = TYTQVK9B48` |
| Codesigning identities | **2 valid** | Development `KP55TZWQK6`; **Apple Distribution: SYNEXUS LLC (TYTQVK9B48)** |
| `CODE_SIGN_STYLE` | Automatic | Xcode build settings |
| `PRODUCT_BUNDLE_IDENTIFIER` | `com.synexus.app` | Unchanged |
| Release identity preference | Apple Distribution | `ios/SyNexusllc/Release.xcconfig` |
| Provisioning profiles on disk | **0** | `~/Library/MobileDevice/Provisioning Profiles` empty |
| Privacy manifest | Bundled | `ios/SyNexusllc/PrivacyInfo.xcprivacy` |
| Capacitor server | `https://www.synexus.pro` | Points at production web shell |
| Unsigned Release simulator compile (prior) | **BUILD SUCCEEDED** | Prior cert docs |
| Signed Archive | **BLOCKED** | Needs App Store profile and/or registered device UDID under org |
| TestFlight upload | **NOT DONE** | Correctly withheld |

---

## Entitlements / capabilities (owner confirm in Xcode)

Confirm project capabilities still match product needs (do not expand without approval):

- Associated domains / deep links as already configured
- Push (if VAPID / APNs used)
- Face ID / Keychain sharing only if already approved
- **No** extra wallet or Hotspot entitlements beyond current AppKit path

Export compliance: `ITSAppUsesNonExemptEncryption = false` — confirm in App Store Connect when creating the record.

---

## Archive readiness checklist (owner interactive)

1. Xcode → Settings → Accounts → SYNEXUS LLC (`TYTQVK9B48`) selected (not Personal Team).
2. Register at least one iOS device **or** let Automatic create **App Store** distribution profile after Distribution cert (already present).
3. App Store Connect app record for `com.synexus.app` + agreements.
4. `xcodebuild … archive` **or** Product → Archive — **stop before Upload**.
5. Owner types explicit approval before any TestFlight/App Store submit.

Example archive (do not run upload):

```bash
xcodebuild -project ios/SyNexusllc.xcodeproj -scheme SyNexusllc \
  -configuration Release -sdk iphoneos -destination 'generic/platform=iOS' \
  -archivePath /tmp/SyNexusllc.xcarchive -allowProvisioningUpdates archive
```

---

## Verdict

| Gate | Status |
| --- | --- |
| Dev + Distribution certs on this Mac | **PASS** |
| Team ID wired | **PASS** |
| Bundle / version policy forward-only | **PASS** (web shell 1.5 / build per project) |
| Provisioning profile present | **FAIL** (none on disk yet) |
| Archive ready to distribute | **BLOCKED** (owner Xcode/ASC steps) |
| Submitted | **BLOCKED** (policy — no submit without approval) |
