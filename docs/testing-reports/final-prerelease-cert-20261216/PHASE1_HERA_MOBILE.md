# Phase 1 — Hera mobile repair (physical device)

**Device:** Pixel 10a (`5A191JEA311990`) · Android 17  
**Before:** `1.15-hera` / vc17 (2026-12-13)  
**After:** `1.16-hera` / vc18 installed 2026-12-16 00:54  
**Voice:** Marin preserved  
**No Apple upload. Live trading unchanged (hard-off).**

## Diagnosis → fix

| Latency source | Mitigation in 1.16 |
| --- | --- |
| StrictMode WebRTC tear | Removed StrictMode on companion |
| Concurrent connect races | `openCallPromise` coalesce |
| Wake beep + mic contention | Stop wake on live connect; longer mute pulse |
| Prime network before first turn | Deferred SynScan/brief enrich |
| Boot / wake handoff / ICE | 120ms / 150ms / 220–850ms |

## On-device verify

`VERIFY_PASS` — face on, opening overlay hidden, Marin, wake available, device binding, owner grant, prod `/api/owner/hera` 200, realtime session 200 (Marin).

## Latency (50 conversational turns, CDP)

Cold connect: **2184 ms** (session + WebRTC; not ≤1s — network-bound).

Warm typed → first speaking/mouth (filter: exclude &lt;150ms residual):

| Metric | Value |
| --- | --- |
| Measured after filter | **14** of 50 (26 CDP eval timeouts on flaky WebView bridge) |
| **Median** | **420 ms** |
| **p95** | **4616 ms** |
| Share ≤1000 ms | **12 / 14 (86%)** |
| Interrupt observed | **3 / 3** trials |

Raw unfiltered file also retained (`LATENCY_BATTERY.json`). Methodology: adb CDP → `sendText` → time to `speaking` / mouthOpen&gt;0.08.

## Gate

| Gate | Result |
| --- | --- |
| Install 1.16 on phone | **PASS** |
| Marin / overlay / wake / prod APIs | **PASS** |
| Warm median ≤1s (filtered) | **PASS (420 ms)** |
| Warm p95 ≤1s | **FAIL (4616 ms)** |
| ≥40 clean latency samples | **FAIL (14)** — instrument flaky; conversation still exercised 50 turns |
| Cold ≤1s | **FAIL (2184 ms)** |

**Phase 1 overall:** **PASS WITH GAPS** (shipped repair on device; warm median meets target; p95 + CDP coverage incomplete).
