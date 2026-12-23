import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

describe("Hera mobile realtime voice latency repair", () => {
  it("keeps warm WebRTC across StrictMode-style remounts and coalesces connect races", () => {
    const hook = read("src/hooks/useHeraRealtime.ts");
    assert.match(hook, /Keep the WebRTC session warm/);
    assert.doesNotMatch(hook, /return \(\) => \{\s*heraLiveVoice\.disconnect\(\);\s*\};/);

    const companionMain = read("src/hera-companion/main.tsx");
    assert.doesNotMatch(companionMain, /from ["']react["'].*StrictMode|import\s*\{\s*StrictMode/);
    assert.match(companionMain, /No StrictMode on companion/);

    const controller = read("src/lib/hera/HeraRealtimeController.ts");
    assert.match(controller, /openCallPromise/);
    assert.match(controller, /realtime connect coalesced/);
    assert.match(controller, /titan-hera-live-connecting/);
    assert.match(controller, /enrichSessionContext/);
    assert.match(controller, /getHeraVoicePreference\(\) \?\? "marin"/);
    assert.match(controller, /interrupt_response: true/);
    assert.match(controller, /turn_detection/);

    const sessionRoute = read("api/_routes/hera/realtime-session.ts");
    assert.match(sessionRoute, /HERA_VOICE_TOOLS/);
    assert.match(sessionRoute, /HERA_OWNER_VOICE_TOOLS/);
  });

  it("stops Android wake recognizer while live voice owns the mic", () => {
    const owner = read("src/pages/OwnerHera.tsx");
    assert.match(owner, /titan-hera-live-connecting/);
    assert.match(owner, /stopCompanionWakeWord/);
    assert.match(owner, /bootDelay = isCompanionShell\(\) \? 120/);
  });

  it("cuts wake→listen delay and strengthens OS beep mute on companion shell", () => {
    const main = read("hera-android/app/src/main/java/com/titanai/hera/MainActivity.java");
    assert.match(main, /},\s*150\);/);
    assert.doesNotMatch(main, /},\s*600\);/);

    const wake = read("hera-android/app/src/main/java/com/titanai/hera/HeraWakeEngine.java");
    assert.match(wake, /BEEP_PULSE_MUTE_MS = 480L/);
    assert.match(wake, /STREAM_DTMF/);
    assert.match(wake, /RESTART_BASE_MS = 1200L/);
  });
});
