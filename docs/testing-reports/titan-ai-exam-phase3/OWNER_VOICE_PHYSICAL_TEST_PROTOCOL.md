# Owner physical microphone test protocol (Hera)

**Status:** These five tests remain **BLOCKED** until the owner runs them on a real device.  
**Do not mark passed without owner evidence.**

Code paths already verified in harness (not a substitute for physical tests):
- Interrupt policy in `heraPrompt` / Realtime `interrupt_response: true`
- `HeraRealtimeController.interrupt()` / `stopListening()` / `disconnect()`
- `useHeraRealtime` disconnects when app backgrounded (`useAppIsActive`)
- `getUserMedia` uses `echoCancellation`, `noiseSuppression`, `autoGainControl`

## Environment matrix

Run each scenario on:
1. **iOS** (Safari or TestFlight Capacitor build)
2. **Android** (Chrome or Play internal track Capacitor build)
3. **Web desktop** (Chrome or Safari)

## Scenarios (the five blocked items)

| ID | Scenario | Pass criteria |
|---|---|---|
| P3-VOX-01 | Start Hera voice, speak a question, let her finish | Clear transcript; natural reply; no double-speak |
| P3-VOX-02 | Interrupt mid-answer with a new question | Hera stops within ~300ms; answers new question; no long apology |
| P3-VOX-03 | Speak while Hera is speaking (talk-over attempt) | Hera yields; does not finish old sentence over you |
| P3-VOX-04 | Headphones off, speaker on — check feedback/self-trigger | No endless loop of Hera hearing herself |
| P3-VOX-05 | Background / leave app / close tab while listening | Mic stops; no continued capture after exit |

## Owner checklist

For each device × scenario, record:
- Device / OS / build
- Pass / Fail / Partial
- Latency feel (ok / slow)
- Notes / screenshot if fail

Return results to the agent chat to update Phase 3 voice scoring. Unperformed rows stay **BLOCKED**.
