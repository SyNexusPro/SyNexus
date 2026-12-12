# Hera companion 1.14 phone verification (Pixel 10a)

Device: 5A191JEA311990 (Pixel 10a)
APK: 1.14-hera / versionCode 16
Wireless: http://192.168.1.188:8787

## Verified on device
- Face + eyelids present; opening/wake circle overlays hidden
- Approved voice pin Marin (`__HERA_APPROVED_VOICE__`, native `approvedVoiceId`)
- Browser TTS fallback locked (`__heraSynthLocked`)
- Owner vault bind + silent grant restore (no repeated login after bind)
- Live Marin WebRTC session: connected, listening, speaking
- Barge-in / interrupt observed (`assistant interrupted`, interrupt snapshot)
- Titan/Hera wake engine available; `HeraWakeService` foreground mic service starts
- Wake service remains after HOME (background FGS)
- Cloud API reachability restored (no UnknownHost/502 DNS); owner `/api/owner/hera` 200

## Diagnosed (not swapped)
- Empty `/api/hera/session` client_secrets mint on production still rejects `session.temperature` (OpenAI unknown_parameter). Live SDP path used by the companion succeeds with Marin.
- Local fix ready in `api/_routes/hera/realtime-session.ts` (temperature removed + non-JSON hardening). Production deploy of that API fix still needed for mint-only clients.

## Guards
- tests/hera-voice/companionRestoreGuards.test.ts
- scripts/verify-hera-companion-protected.mjs
- checkpoint/hera-android-restore-1.14-20261211
