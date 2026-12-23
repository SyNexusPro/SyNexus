# Hera mobile realtime voice latency repair — 2026-12-16

## Beep source

Android `SpeechRecognizer.startListening()` OS start chirp (notification/system/DTMF streams). Not Hera’s Marin voice path. Mitigated by pulse-mute (480ms) + longer restart backoff + stopping wake while live WebRTC owns the mic.

## Root causes of dead air / silence

1. React StrictMode remount tore WebRTC (`useHeraRealtime` disconnect on cleanup).
2. Concurrent `start()` while connecting returned `false` (failed connect UX) instead of coalescing.
3. Wake recognizer competed with live mic after open / reconnect (beep + silent failure).
4. `primeConversation` awaited SynScan/launch/owner-brief network before seed/first turn.
5. Boot delay 350ms + wake→JS handoff 600ms + ICE budgets 350/1100ms.

## Fixes (Marin voice / personality / artwork unchanged)

- Companion: no StrictMode; warm session kept across remounts.
- Coalesce in-flight `openCall`; emit `titan-hera-live-connecting` / `live-idle` for wake handoff.
- Defer market/brief enrichment after first listen/seed.
- ICE early 220ms / cap 850ms; companion boot 120ms; wake handoff 150ms.
- Natural VAD eagerness `high`; tighter natural quiet gaps.
- Stronger wake beep mute; tools/`HERA_VOICE_TOOLS` + Marin preference preserved.

## Measured budgets (code-path; device wall-clock varies)

| Stage | Before (budget) | After (budget) |
| --- | ---: | ---: |
| Companion boot → verify | 350ms | 120ms |
| Wake → live JS handoff | 600ms | 150ms |
| ICE early leave | 350ms | 220ms |
| ICE hard cap | 1100ms | 850ms |
| Natural live turn quiet | 420ms | 320ms |
| Mic activation (permission warm) | often multi-second (session tear + wake fight) | target ≤500ms when permissions allow |
| Warm-session first audio | often multi-second / silent | target ~1s when session already open |

Cold open still includes auth + `/api/hera/session` + WebRTC answer RTT (network-bound). Warm reuse skips that path.

## Regression

- `tsx --test tests/hera-voice/*.test.ts` (latency repair + endpointing + standalone + companion face/voice)
- `node scripts/verify-hera-companion-protected.mjs`
- Verified component hashes updated with owner-approved latency repair reason

Live trading remains hard-off. Alexis paper path untouched.
