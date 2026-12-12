import assert from "node:assert/strict";
import test from "node:test";
import {
  ALEXIS_ASSIST_MODEL_DEFAULT,
  HERA_CHAT_MODEL,
  HERA_CHAT_MODEL_FREE,
  HERA_ELEVENLABS_MODEL,
  HERA_EMBEDDING_MODEL,
  HERA_LIVE_MODEL,
  HERA_REALTIME_MODEL,
  HERA_REASONING_MODEL,
  HERA_TRANSCRIBE_MODEL,
  HERA_TTS_MODEL,
  alexisAssistModel,
  heraEmbeddingModel,
  heraTranscribeModel,
  liveModelLadder,
  realtimeModelLadder,
  transcribeModelLadder,
} from "./modelDefaults.ts";

test("Hera defaults pin the current OpenAI generation", () => {
  assert.equal(HERA_REALTIME_MODEL, "gpt-realtime-2.1");
  assert.equal(HERA_LIVE_MODEL, "gpt-live-1.1");
  assert.equal(HERA_CHAT_MODEL, "gpt-6.2-sol");
  assert.equal(HERA_CHAT_MODEL_FREE, "gpt-6.1-terra");
  assert.equal(HERA_REASONING_MODEL, "gpt-6.2-astra");
  assert.equal(HERA_TRANSCRIBE_MODEL, "gpt-4o-transcribe");
  assert.equal(HERA_TTS_MODEL, "gpt-4o-mini-tts");
  assert.equal(HERA_EMBEDDING_MODEL, "text-embedding-3-small");
  assert.equal(HERA_ELEVENLABS_MODEL, "eleven_turbo_v2_5");
  assert.equal(ALEXIS_ASSIST_MODEL_DEFAULT, HERA_CHAT_MODEL);
});

test("realtime and live ladders prefer newest first", () => {
  assert.equal(realtimeModelLadder()[0], HERA_REALTIME_MODEL);
  assert.equal(liveModelLadder()[0], HERA_LIVE_MODEL);
  assert.equal(realtimeModelLadder("gpt-realtime-2.1")[0], "gpt-realtime-2.1");
  assert.equal(realtimeModelLadder("gpt-realtime-9-experimental")[0], "gpt-realtime-9-experimental");
});

test("Alexis assist tracks Hera chat tip-of-line", () => {
  assert.equal(alexisAssistModel({}), HERA_CHAT_MODEL);
  assert.equal(alexisAssistModel({ ALEXIS_ASSIST_MODEL: "gpt-6.2-astra" }), "gpt-6.2-astra");
  assert.equal(alexisAssistModel({ HERA_OPENAI_MODEL: "gpt-6.2-sol" }), "gpt-6.2-sol");
});

test("transcribe ladder prefers full quality over mini", () => {
  assert.equal(transcribeModelLadder()[0], HERA_TRANSCRIBE_MODEL);
  assert.equal(heraTranscribeModel({}), HERA_TRANSCRIBE_MODEL);
  assert.equal(heraTranscribeModel({ OPENAI_STT_MODEL: "whisper-1" }), "whisper-1");
  assert.equal(heraEmbeddingModel({}), HERA_EMBEDDING_MODEL);
});
