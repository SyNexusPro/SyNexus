# Hera phone fix — 1.18-hera (vc20) [supersedes 1.17]

**Date:** 2026-12-16  
**Device measured:** Pixel 10a (`5A191JEA311990`)  
**Voice/face/personality:** Marin locked — unchanged  
**Live trading:** hard-off — unchanged  
**Alexis paper:** untouched (runner still alive)

## Measured diagnosis (before fix, 1.16)

| Segment | Measured |
| --- | --- |
| Cold connect total | **5.75–7.08s** to `realtime connected` |
| Mic acquisition (cold) | **3.19–4.58s** |
| Raw `getUserMedia` (warm, CDP) | **270ms** |
| Server SDP answer | ~1.3–2.2s |
| Warm reconnect total | 3.9s (mic 1.8s) |

### Root causes found

1. **Bluetooth SCO route negotiation (~3.6s).** Device log at `06:01:37.97` shows Chromium setting communication device to the owner's Beats (`bt_sco`) 3.6s after mic request; mic only opened after SCO patch completed. Every cold connect paid this.
2. **Fallback STT race.** In `OracleSupremeChat`, fallback speech recognition was enabled while WebRTC was still connecting (`textTalk = screenMode && !liveVoice`), competing for the mic.
3. **Mic gated on warm-ups.** `HeraRealtimeController.openCall` used `Promise.all([getUserMedia, unlockAudio, authHeaders])` — speaker-unlock (AudioContext resume on Android) delayed capture start.
4. **Mic-guard latch (latent “can't talk”).** Companion `__heraStopMic` set `__heraMicPaused=true` on pause; nothing ever cleared it, so any later `getUserMedia` in the same WebView lifetime rejected `NotAllowedError`.
5. **Server serial session fallback.** Live (1.6s timeout) then Realtime (5s) sequential on `/api/hera/session` stacked worst-case cold time.

## Fixes in 1.17

| Fix | File |
| --- | --- |
| Prefer built-in speaker as communication device on create/resume; release on pause | `hera-android/.../MainActivity.java` |
| Add `__heraResumeMic`; call on resume, wake intent, and mic-permission grant | `MainActivity.java` |
| Fallback STT only when live session is permanently `unavailable`, never while connecting | `src/components/OracleSupremeChat.tsx` |
| Mic no longer gated on speaker-unlock / auth warm-up (they continue in background) | `src/lib/hera/HeraRealtimeController.ts` |
| Live vs Realtime session creation raced server-side; first success wins | `api/_routes/hera/realtime-session.ts` (needs Vercel deploy) |
| Version forward-only | `versionCode 19`, `1.17-hera`, manifests synced |

Protected hashes refreshed **only** for the three intentionally changed locked files, with owner approval in chat (Marin/wake/TTS hard pins still enforced).

## New developer capability (safe)

Hera gained two **read-only** approved tools (no trade/sign/deploy/delete):

- `developer_status` — owner dev jobs + change proposals awaiting approval.
- `system_investigation` — self-diagnosis: branch, integrations present/missing, agents, open assignments, remembered owner decisions (no secrets).

Routed in chat when asked about developer status / self-improvement. Existing proposal/worktree gates unchanged: she may diagnose, propose, and prepare in a protected worktree; merge/deploy/security/live-trading stay owner-gated or blocked. Memory/recall (`memory_search`) and Alexis learning tools unchanged — no new duplicate agent system.

## Verification

- `tests/hera-voice/companionRestoreGuards.test.ts` + hera upgrades + developer policy/command tests: **24/24 pass** (run combined with upgrades suite).
- `npm run test:hera-voice`: **21/21 pass**.
- `verify-hera-companion-protected.mjs`: **OK (18 hashes)**.
- APK built: `hera-android/app/build/outputs/apk/release/app-release.apk`, copied to `releases/hera-companion/` and `public/hera-companion/`.
- 1.17 installed once pre-speaker-fix and cold-measured; **final speaker-fix APK not yet installed — phone disconnected from USB before install.**

## Final state (updated)

- **1.18-hera / vc20 installed on the Pixel** and live on OTA (`www.synexus.pro/hera-companion/update.json` → vc20) after owner-approved Vercel deploys.
- Speaker-first native routing was tried in a 1.17 build and **reverted** — Chromium re-routes to the connected Beats (BT SCO) regardless, and cold mic got slower in that build.
- Remaining cold-mic cost is dominated by **Bluetooth SCO negotiation with the connected Beats headset** (measured 3–12s, varies with headset wake state). On speaker route (earlier today) the same path was materially faster. This is an Android/BT environment cost, not a Hera code stall anymore: raw warm `getUserMedia` = 270ms.
- Owner verify before connect also adds several seconds on cold launch (authing retry loop).

## Still requires owner

1. Talk test on the phone (with and without Beats) — agent cannot speak into the device.
2. Background→resume talk test in hand (USB dropped during the automated attempt).
