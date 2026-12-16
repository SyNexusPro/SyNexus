import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { liveQuietForTranscript, soundsUnfinished } from "../../src/lib/hera/endpointing";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

describe("standalone Hera regression guards", () => {
  it("keeps the approved face and permanently disables the mouth-circle overlay", () => {
    const css = read("src/index.css");
    assert.match(css, /\.hera-hologram__opening\s*\{[\s\S]*?display:\s*none\s*!important/);
    const companion = read("src/hera-companion/companion.css");
    assert.match(companion, /hera-hologram__opening/);
    assert.match(companion, /display:\s*none/);
    const portrait = read("src/components/hera/HeraHologramPortrait.tsx");
    assert.match(portrait, /hera-face\.jpg\?v=holo-v2/);
    assert.doesNotMatch(portrait, /hera-hologram__opening/);
    assert.doesNotMatch(portrait, /hera-hologram__feat--lip-l/);
  });

  it("stops companion speech when the owner starts talking", () => {
    const controller = read("src/lib/hera/HeraRealtimeController.ts");
    assert.match(controller, /hera-companion/);
    assert.match(controller, /this\.interrupt\(\)/);
    assert.match(controller, /speechSynthesis\?\.cancel\(\)/);
    assert.match(controller, /interrupt_response: true/);
  });

  it("keeps listening through an unfinished sentence", () => {
    assert.equal(soundsUnfinished("I want to look at bitcoin and"), true);
    assert.ok(liveQuietForTranscript("I want to look at bitcoin and") > liveQuietForTranscript("Show me SYN."));
  });

  it("queues daily reports silently in the companion until the owner asks", () => {
    const chat = read("src/components/OracleSupremeChat.tsx");
    assert.match(chat, /hera_daily_report_queue/);
    assert.match(chat, /if \(companion\) \{/);
    assert.match(chat, /if \(companion && liveVoice\) return;/);
  });

  it("keeps the verified companion voice and face files unchanged without owner approval", () => {
    const lock = JSON.parse(read("hera-android/verified-components.json")) as {
      approvalRequired: boolean;
      files: Record<string, string>;
    };
    assert.equal(lock.approvalRequired, true);
    for (const [path, expected] of Object.entries(lock.files)) {
      const actual = createHash("sha256").update(readFileSync(new URL(`../../${path}`, import.meta.url))).digest("hex");
      assert.equal(actual, expected, `${path} changed; owner approval is required before replacing a verified Hera component`);
    }
  });
});
