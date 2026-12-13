# Your five Hera microphone tests — simple steps

**These are not done until you run them.** Tell me the results when finished (Pass / Fail / Partial + device).

Use **web first** (fastest): open SyNexus in Chrome or Safari on your computer, sign in, open Hera voice (the live mic / talk control you normally use).

Allow microphone permission when the browser asks.

---

## Test 1 — Normal conversation
1. Start Hera listening.
2. Ask: “Hera, what is SyNScan?”
3. Stay quiet and let her finish.

**Pass if:** You hear a clear answer and she does not talk over herself.

---

## Test 2 — Interrupt her
1. Ask something longer: “Hera, explain Pantheon versus Next Level.”
2. While she is still talking, interrupt with: “Stop — is Alexis included with Next Level?”

**Pass if:** She stops quickly and answers the new question (should be no — Alexis is Pantheon).

---

## Test 3 — Talk over her
1. Ask her to explain a coin risk.
2. While she is speaking, keep talking over her with a new short question.

**Pass if:** She yields to you instead of finishing the old sentence on top of you.

---

## Test 4 — Speaker feedback (no headphones)
1. Take headphones off; use the device speaker.
2. Start Hera voice at a normal volume.
3. Ask one short question and listen.

**Pass if:** She does not get stuck in a loop hearing herself and answering forever.

---

## Test 5 — Stop when you leave
1. Start Hera listening.
2. Switch apps / close the tab / lock the phone (whichever matches how you use SyNexus).

**Pass if:** The mic stops (browser/OS no longer shows active mic for SyNexus).

---

## Optional: same five on phone
Repeat Tests 1–5 on **iPhone** (Safari or TestFlight when available) and **Android** (Chrome or your debug APK).

## How to report back
Copy this and fill it in:

```
Device:
Build/URL:

1 Normal: Pass / Fail / Partial — notes:
2 Interrupt: Pass / Fail / Partial — notes:
3 Talk-over: Pass / Fail / Partial — notes:
4 Feedback: Pass / Fail / Partial — notes:
5 Exit/stop: Pass / Fail / Partial — notes:
```

Full protocol detail: `OWNER_VOICE_PHYSICAL_TEST_PROTOCOL.md` (still BLOCKED until you run these).
