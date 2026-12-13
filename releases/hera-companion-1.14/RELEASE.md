# Hera companion 1.14-hera (versionCode 16)

## Restore focus
- Approved voice pin: Marin (`__HERA_APPROVED_VOICE__`, native `approvedVoiceId`, TTS fallback blocked)
- Titan/Hera on-device wake: `HeraWakeEngine` + `HeraWakeService` (mic FGS)
- Companion starts wake when backgrounded; `hera-native-wake` resumes conversation
- CloudHttp DoH / IPv4 / www→apex fallback for synexus.pro DNS failures
- Face: blinks restored, opening/wake circle overlays suppressed
- Regression guards: `tests/hera-voice/companionRestoreGuards.test.ts` + `scripts/verify-hera-companion-protected.mjs`
- Checkpoint: `checkpoint/hera-android-restore-1.14-20261211`

## Wireless install
Open on phone Wi-Fi: http://192.168.1.188:8787
APK sha256: b497c001c11bb12b9f69e9337f9b7c64774f66295d769a9752b343a110fe8509
Size: 8051022 bytes

## Phone verification
Run after USB/wireless adb: `node scripts/verify-hera-companion-on-device.mjs`
Do not treat restore as complete until VERIFY_PASS.
