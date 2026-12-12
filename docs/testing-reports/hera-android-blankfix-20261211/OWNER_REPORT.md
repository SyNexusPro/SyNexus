# Hera Android blank-screen repair — owner report

Generated: 2026-12-11 (v1.11-hera)

## Root cause

1. **Primary:** The companion hard-coded `http://127.0.0.1:5173/hera.html`. On device without USB `adb reverse` + local Vite, Logcat showed `dst=[127.0.0.1]:5173 err=111` → black WebView.
2. **Secondary:** Pointing only at production `/owner/hera` still painted a black shell (full SPA + asset path issues in the plain WebView).
3. **Fix architecture:** Bundle the **standalone companion** UI into the APK and proxy `/api/*` to live `https://www.synexus.pro` (secrets remain server-side).

## Fix summary

| Item | Result |
| --- | --- |
| Package | `com.titanai.hera` (not full SyNexus) |
| Version | **1.11-hera** / versionCode **13** |
| UI | Bundled `assets/www/hera.html` via WebViewAssetLoader |
| API | Native `HeraNative.apiFetch` bridge + GET proxy → `https://www.synexus.pro` |
| Startup | “Starting companion…” then visible error + **Retry** on failure |
| Face / voice / icons | Verified hashes unchanged; purple launcher preserved |
| Live trading | Not enabled |

## Device verification (installed)

| Check | Result |
| --- | --- |
| Install | Success |
| WebView URL | `https://appassets.androidplatform.net/assets/www/hera.html` |
| Cold start screenshot | **God mode owner login visible** (not blank) |
| Reopen after force-stop | Same login UI restored |
| Localhost Vite | No hits |
| APK | `releases/hera-companion-1.11-debug.apk` |

Screenshot evidence: `docs/testing-reports/hera-android-blankfix-20261211/hera-verify-v111.png`

## Files changed

- `hera-android/app/src/main/java/com/titanai/hera/MainActivity.java`
- `hera-android/app/build.gradle` (+ androidx.webkit)
- `hera-android/app/src/main/res/xml/hera_network_security.xml`
- `hera-android/app/src/main/AndroidManifest.xml`
- `hera-android/app/src/main/assets/www/**` (built companion)
- `vite.hera.config.ts`, `scripts/build-hera-companion-assets.mjs`
- `tests/hera-voice/androidCompanionShell.test.ts`
- `scripts/certification/forward-only-gate.mjs`

## Tests

- Standalone Hera regression: pass (verified face/voice files unchanged)
- Android companion shell tests: pass
- Forward-only gate: pass

## Remaining issues

1. **Owner sign-in required** on first launch (God mode form). After you enter owner credentials, Hera face/voice/Alexis/memory unlock against the live backend.
2. Production CORS cannot serve `appassets.androidplatform.net` directly; the native API bridge is required (in place). WebSocket realtime may need the same bridge treatment if a channel fails after login — report if voice session cannot connect.
3. Footer text on the login form still mentions `npm run dev` (existing GodModeLogin copy); cosmetic only in the companion shell.
4. Interactive mic/conversation after login still needs your credentials on-device (cannot complete owner auth from this session without secrets).

## Success declaration

**Blank screen is fixed on the installed companion.** The app now shows the standalone Hera owner login against the bundled companion UI with live API bridging. Full voice conversation verification awaits owner login on the phone.
