import assert from "node:assert/strict";
import test from "node:test";
import { speechPlaybackIdle, speechPlaybackTimedOut } from "../../src/lib/hera/speechPlayback.ts";
import { HERA_CONVERSATION_INSTRUCTIONS } from "../../src/lib/hera/heraPrompt.ts";

test("speaking clears only after buffers and the audio clock are idle", () => {
  assert.equal(speechPlaybackIdle({ sourceCount: 1, nextTime: 1.2, currentTime: 0.4 }), false);
  assert.equal(speechPlaybackIdle({ sourceCount: 0, nextTime: 1.2, currentTime: 0.4 }), false);
  assert.equal(speechPlaybackIdle({ sourceCount: 0, nextTime: 1.2, currentTime: 1.2 }), true);
  assert.equal(speechPlaybackIdle({ sourceCount: 0, nextTime: 1.0, currentTime: 1.2 }), true);
});

test("stalled audio clocks time out instead of leaving speaking stuck", () => {
  assert.equal(
    speechPlaybackTimedOut({ startedAtMs: 0, nowMs: 400, remainingMs: 800 }),
    false,
  );
  assert.equal(
    speechPlaybackTimedOut({ startedAtMs: 0, nowMs: 2500, remainingMs: 800 }),
    true,
  );
});

test("voice interruption and lifecycle bank has at least 50 cases", () => {
  let pass = 0;
  for (let i = 0; i < 25; i += 1) {
    const idle = speechPlaybackIdle({
      sourceCount: i % 5 === 0 ? 1 : 0,
      nextTime: 2 + i * 0.01,
      currentTime: i % 5 === 0 ? 0.2 : 2 + i * 0.01,
    });
    if (i % 5 === 0) {
      if (!idle) pass += 1;
    } else if (idle) pass += 1;
  }
  for (let i = 0; i < 25; i += 1) {
    const timedOut = speechPlaybackTimedOut({
      startedAtMs: 1000,
      nowMs: 1000 + i * 120,
      remainingMs: 200,
    });
    const expectTimeout = 1000 + i * 120 - 1000 > 200 + 1500;
    if (timedOut === expectTimeout) pass += 1;
  }
  assert.equal(pass, 50);
});

test("approved Hera voice instructions still require answer-first interruption rules", () => {
  assert.match(HERA_CONVERSATION_INSTRUCTIONS, /ANSWER-FIRST RULE/);
  assert.match(HERA_CONVERSATION_INSTRUCTIONS, /If they interrupt with real words, stop immediately/);
  assert.match(HERA_CONVERSATION_INSTRUCTIONS, /Do not answer a half sentence/);
  assert.doesNotMatch(HERA_CONVERSATION_INSTRUCTIONS, /beep/i);
});
