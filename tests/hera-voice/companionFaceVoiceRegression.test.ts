import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

describe("Hera companion face + voice regression guards", () => {
  it("restores hologram motion under native-android and hides face circle overlays", () => {
    const css = read("src/index.css");
    assert.match(css, /html\.native-android\.hera-companion \.hera-hologram/);
    assert.match(css, /animation:\s*revert\s*!important/);
    assert.match(css, /hera-hologram--wake-forward::after/);
    assert.match(css, /hera-hologram__opening/);
    assert.match(css, /display:\s*none\s*!important/);
  });

  it("keeps companion blinks enabled even when the OS prefers reduced motion", () => {
    const perf = read("src/lib/hera/hologramPerf.ts");
    assert.match(perf, /hera-companion/);
    assert.match(perf, /isHeraCompanionShell/);
    assert.match(perf, /return false/);
  });

  it("retries silent owner auth in the companion instead of instantly forcing God-mode", () => {
    const owner = read("src/pages/OwnerHera.tsx");
    assert.match(owner, /hasRestoredOwnerSession/);
    assert.match(owner, /isCompanionShell/);
    assert.match(owner, /reducedMotion=\{false\}/);
    assert.match(owner, /enterReady\(attempt/);
  });

  it("Android shell injects circle/opening kill CSS and keeps approved Marin voice path intact", () => {
    const main = read("hera-android/app/src/main/java/com/titanai/hera/MainActivity.java");
    assert.match(main, /hera-hologram--wake-forward::after/);
    assert.match(main, /hera-hologram__opening/);
    assert.match(main, /animation:revert/);
    assert.match(main, /__HERA_APPROVED_VOICE__='marin'/);
    assert.match(main, /refusing browser TTS fallback/);
    const preference = read("src/lib/hera/heraVoicePreference.ts");
    assert.match(preference, /marin-sultry-mid-1/);
    assert.match(preference, /__HERA_APPROVED_VOICE__/);
    const controller = read("src/lib/hera/HeraRealtimeController.ts");
    assert.match(controller, /getHeraVoicePreference\(\) \?\? "marin"/);
    assert.match(controller, /interrupt_response: true/);
  });
});
