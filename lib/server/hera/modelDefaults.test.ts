import assert from "node:assert/strict";
import test from "node:test";
import {
  HERA_CHAT_MODEL,
  HERA_CHAT_MODEL_FREE,
  HERA_LIVE_MODEL,
  HERA_REALTIME_MODEL,
  HERA_REASONING_MODEL,
  liveModelLadder,
  realtimeModelLadder,
} from "./modelDefaults.ts";

test("Hera defaults pin the current OpenAI generation", () => {
  assert.equal(HERA_REALTIME_MODEL, "gpt-realtime-2.1");
  assert.equal(HERA_LIVE_MODEL, "gpt-live-1.1");
  assert.equal(HERA_CHAT_MODEL, "gpt-6.2-sol");
  assert.equal(HERA_CHAT_MODEL_FREE, "gpt-6.1-terra");
  assert.equal(HERA_REASONING_MODEL, "gpt-6.2-astra");
});

test("realtime and live ladders prefer newest first", () => {
  assert.equal(realtimeModelLadder()[0], HERA_REALTIME_MODEL);
  assert.equal(liveModelLadder()[0], HERA_LIVE_MODEL);
  assert.equal(realtimeModelLadder("gpt-realtime-2.1")[0], "gpt-realtime-2.1");
  assert.equal(realtimeModelLadder("gpt-realtime-9-experimental")[0], "gpt-realtime-9-experimental");
});
