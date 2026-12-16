# SyNexus iOS — Apple Team + TestFlight prep (2026-12-16)

**Organization:** SYNEXUS LLC  
**Team ID:** `TYTQVK9B48`  
**Enrollment:** Organization · Role: Account Holder  
**Submit to App Store Connect / TestFlight:** **NOT DONE** — waiting for owner approval before upload.

---

## Configured in repo / local machine

| Item | Value |
| --- | --- |
| Bundle ID | `com.synexus.app` (unchanged) |
| Display name | SyNexus |
| Version / build | **1.5 / 3** |
| Signing style | **Automatic** |
| Local Team file | `ios/App/Team.xcconfig` → `APPLE_DEVELOPMENT_TEAM = TYTQVK9B48` (**gitignored**) |
| Resolved `DEVELOPMENT_TEAM` | `TYTQVK9B48` |
| Release identity preference | `Apple Distribution` (via `ios/SyNexusllc/Release.xcconfig`) |
| Capacitor remote host | `https://www.synexus.pro` |
| Privacy manifest | Bundled in `ios/SyNexusllc/PrivacyInfo.xcprivacy` |
| Alexis live trading | **HARD-OFF** (lockdown tests 4/4 pass) |

Unsigned Release simulator build: **BUILD SUCCEEDED**.

---

## Verification results (this Mac)

| Check | Result |
| --- | --- |
| Team ID wired into Xcode build settings | **PASS** |
| Bundle ID preserved | **PASS** (`com.synexus.app`) |
| Automatic signing enabled in project | **PASS** |
| Codesigning identities | **1** — `Apple Development: Christopher Debates (KP55TZWQK6)` only |
| Apple Distribution cert for `TYTQVK9B48` | **MISSING** |
| Provisioning profiles for `com.synexus.app` | **NONE** |
| Signed device / Archive | **FAIL** — Apple returns: team has no registered devices; no Development profile for `com.synexus.app` |
| App Store Connect app record | **Not verifiable from CLI** without your ASC login |

Xcode Accounts still show a **Personal Team** (`9R2AKCXC77`) as last provisioning team. The paid **SYNEXUS LLC** team must be selected in Xcode after you refresh Accounts.

---

## Owner authorization still required (in order)

### 1. Xcode Accounts (interactive Apple ID)

1. Open **Xcode → Settings → Accounts**.
2. Sign in with the Apple ID that is **Account Holder** for SYNEXUS LLC.
3. Select team **SYNEXUS LLC (`TYTQVK9B48`)** — not the free Personal Team.
4. **Manage Certificates…** → create **Apple Development** (optional for device debug) and **Apple Distribution** (required for TestFlight).
5. Confirm `security find-identity -v -p codesigning` lists a Distribution identity for the org.

### 2. Devices / Development profiles (one of)

- **Option A (recommended for debug):** Connect an iPhone → Xcode trusts it → register UDID under the org, **or**
- **Option B (TestFlight-only):** Skip Development; create **App Store** distribution via Automatic signing after Distribution cert exists (Archive destination App Store Connect).

### 3. App Store Connect

1. [appstoreconnect.apple.com](https://appstoreconnect.apple.com) → create/open app **SyNexus**, bundle `com.synexus.app`, SKU of your choice.
2. Complete Agreements, Tax, Banking if prompted.
3. Privacy Nutrition Labels (mic, speech, Face ID, camera/photos, account as used).
4. Export compliance: app sets `ITSAppUsesNonExemptEncryption = false` (confirm in ASC).

### 4. Archive (do not upload until you approve)

```bash
# After Distribution cert exists for TYTQVK9B48:
xcodebuild -project ios/SyNexusllc.xcodeproj -scheme SyNexusllc \
  -configuration Release -sdk iphoneos -destination 'generic/platform=iOS' \
  -archivePath /tmp/SyNexusllc.xcarchive -allowProvisioningUpdates archive
```

Or: Xcode → **Product → Archive** → Organizer → **Distribute App → App Store Connect** — **stop before Upload** until you explicitly approve submit.

### 5. Prod web shell reminder

Capacitor loads `https://www.synexus.pro`. Current production should remain the SynScan-ready `main` tip before shipping a shell that points at prod.

---

## Explicitly not done

- No TestFlight / App Store Connect **upload**
- No live trading enablement
- No bundle ID change
- No feature rollback
