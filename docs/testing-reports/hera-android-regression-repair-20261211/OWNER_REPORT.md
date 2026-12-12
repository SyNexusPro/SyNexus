# Hera Mobile Regression Repair — Owner Report

Generated: 2026-12-11 (v1.13-hera)

## Root causes

1. **Circle / frozen face chrome**  
   Companion forces `html.native-android`. Global CSS then does `html.native-android * { animation: none !important }`. That left the wake-pulse `::after` (a large circular overlay on her portrait) stuck, and stripped hologram motion chrome.

2. **Eyes not blinking**  
   On phones, `prefers-reduced-motion` and/or the companion’s forced `native-android` path effectively froze facial motion. Lid sheets are JS-driven; companion now forces `prefersReducedMotion() === false` so lids/blinks stay on.

3. **Not speaking**  
   Live session requires owner auth (`/api/hera/session` → `401 sign_in_required` when unbound). God-mode was blocking the face after verify failed, and the owner vault was empty on a fresh install — so the voice pipeline never reached Marin.

## Fixes (no locked face/voice source edits)

| File | Change |
| --- | --- |
| `src/index.css` | Restore hologram animation under companion; hide wake circle / opening / rings |
| `src/lib/hera/hologramPerf.ts` | Companion never treats reduced-motion as “no blinks” |
| `src/pages/OwnerHera.tsx` | Silent auth retries; face stays up; force lids on; God-mode only after bind failure |
| `hera-android/.../MainActivity.java` | Matching overlay kill CSS; keep `hera-authing` when vault bound |
| `hera-android/app/build.gradle` | **1.13-hera** / versionCode **15** |
| `tests/hera-voice/companionFaceVoiceRegression.test.ts` | New regression guards |

Verified locked components (`hera-android/verified-components.json`) remain **PRESERVE_OK** (Marin voice path unchanged).

## Checkpoint

`checkpoint/hera-android-pre-regression-repair-20261211/` (pre-repair snapshot of Android shell + Hera sources).

## Tests run

- `tests/hera-voice/companionFaceVoiceRegression.test.ts` — pass
- `tests/hera-voice/androidCompanionShell.test.ts` — pass
- Forward-only gate — pass
- Locked hash check — PRESERVE_OK
- `assembleDebug` — BUILD SUCCESSFUL → `releases/hera-companion-1.13-debug.apk`

## Device verification status

**Not completed yet** — Pixel was disconnected during this repair (`adb devices` empty). Voice playback, barge-in, and no-circle screenshot require the phone on USB or Wi‑Fi install.

## Install

USB (when connected):

```bash
export PATH=/tmp/hera-android-tools/sdk/platform-tools:$PATH
adb install -r releases/hera-companion-1.13-debug.apk
adb shell am start -n com.titanai.hera/.MainActivity
```

Wireless (same Wi‑Fi as this Mac):

```bash
node scripts/serve-hera-companion-apk.mjs
```

Open the printed URL on the phone → Download APK → Install.

After first God-mode bind on this device, relaunch should stay signed in via the encrypted vault (no repeated login wall).
