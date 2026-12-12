# iOS Xcode project — canonical

**Use for signing / TestFlight:** `ios/App/App.xcodeproj`  
Team ID: set `APPLE_DEVELOPMENT_TEAM` in `ios/App/Team.xcconfig` (owner authorization required).

**Do not use for release:** `ios/SyNexusllc.xcodeproj` — legacy stub with empty `DEVELOPMENT_TEAM`. Kept only to avoid accidental deletion during audit; prefer `ios/App`.

Privacy Manifest: `ios/App/App/PrivacyInfo.xcprivacy`.
